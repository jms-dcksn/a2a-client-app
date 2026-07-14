import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage, ClientState, ConnectionMetadata } from "@/lib/types";
import { ApiClientError } from "@/lib/client/api";

const mocks = vi.hoisted(() => ({
  deleteConnection: vi.fn(),
  fetchAgentCard: vi.fn(),
  fetchAppConfig: vi.fn(),
  loadClientState: vi.fn(),
  saveClientState: vi.fn(),
  saveConnection: vi.fn(),
  sendChatMessage: vi.fn(),
}));

vi.mock("@/lib/client/api", () => ({
  ApiClientError: class ApiClientError extends Error {
    constructor(
      public readonly code: string,
      message: string,
      public readonly status: number,
    ) {
      super(message);
      this.name = "ApiClientError";
    }
  },
  deleteConnection: mocks.deleteConnection,
  fetchAgentCard: mocks.fetchAgentCard,
  fetchAppConfig: mocks.fetchAppConfig,
  saveConnection: mocks.saveConnection,
  sendChatMessage: mocks.sendChatMessage,
}));

vi.mock("@/lib/local-store", () => ({
  loadClientState: mocks.loadClientState,
  saveClientState: mocks.saveClientState,
}));

const EMPTY_STATE: ClientState = {
  connections: [],
  sessions: [],
  messages: [],
};

function createConnection(overrides: Partial<ConnectionMetadata> = {}): ConnectionMetadata {
  return {
    id: "conn-1",
    name: "Agent One",
    baseUrl: "https://agent.example.com",
    authMode: "bearer",
    hasToken: true,
    createdAt: "2026-07-09T00:00:00.000Z",
    updatedAt: "2026-07-09T00:00:00.000Z",
    ...overrides,
  };
}

const discovery = {
  agentCard: { name: "Discovered Agent", skills: [] },
  rawAgentCard: { name: "Discovered Agent", skills: [] },
};

describe("useA2AClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadClientState.mockReturnValue(EMPTY_STATE);
    mocks.deleteConnection.mockResolvedValue(undefined);
    mocks.fetchAgentCard.mockResolvedValue(discovery);
    mocks.fetchAppConfig.mockResolvedValue({
      defaultConnection: createConnection({
        id: "default-uipath-web-search-agent",
        name: "Default Agent",
      }),
    });
    mocks.saveConnection.mockResolvedValue(undefined);
    mocks.sendChatMessage.mockResolvedValue(undefined);
  });

  it("sets isReady to true after hydration completes", async () => {
    const { useA2AClient } = await import("./useA2AClient");

    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => {
      expect(mocks.loadClientState).toHaveBeenCalledTimes(1);
      expect(result.current.isReady).toBe(true);
    });
  });

  it("hydrates local state with the runtime default before becoming ready", async () => {
    const runtimeDefault = createConnection({
      id: "default-uipath-web-search-agent",
      name: "Environment Agent",
      baseUrl: "https://environment.example.com",
      hasToken: true,
    });
    mocks.fetchAppConfig.mockResolvedValue({ defaultConnection: runtimeDefault });

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => {
      expect(mocks.fetchAppConfig).toHaveBeenCalledTimes(1);
      expect(mocks.loadClientState).toHaveBeenCalledWith(
        window.localStorage,
        expect.objectContaining({ name: "Environment Agent", hasToken: true }),
      );
      expect(result.current.isReady).toBe(true);
    });
  });

  it("keeps isReady true after deleting the last connection and emptying state", async () => {
    const connection = createConnection();
    mocks.loadClientState.mockReturnValue({
      ...EMPTY_STATE,
      connections: [connection],
      selectedConnectionId: connection.id,
    });

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
      expect(result.current.state.connections).toHaveLength(1);
    });

    await act(async () => {
      await result.current.removeConnection(connection.id);
    });

    expect(result.current.state.connections).toEqual([]);
    expect(result.current.isReady).toBe(true);
  });

  it("clears stale error on successful send and updates pending assistant to sent", async () => {
    const connection = createConnection();
    mocks.loadClientState.mockReturnValue(EMPTY_STATE);
    mocks.sendChatMessage.mockImplementation(async ({ sessionId }: { sessionId: string }) => ({
      id: "assistant-from-server",
      sessionId,
      role: "assistant",
      content: "All set",
      status: "sent",
      createdAt: "2026-07-09T00:01:00.000Z",
    } satisfies ChatMessage));

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => {
      expect(mocks.loadClientState).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      await result.current.sendMessage("hello without a connection");
    });

    expect(result.current.error).toEqual({
      message: "Select an agent connection first",
    });

    act(() => {
      result.current.dispatch({ type: "connection.saved", connection });
    });

    await waitFor(() => {
      expect(result.current.selectedConnection?.id).toBe(connection.id);
    });

    await act(async () => {
      await result.current.sendMessage("Hello again");
    });

    expect(result.current.error).toBeUndefined();

    await waitFor(() => {
      const assistant = result.current.visibleMessages.find((message) => message.role === "assistant");
      expect(assistant).toMatchObject({
        content: "All set",
        status: "sent",
      });
      expect(assistant?.id).not.toBe("assistant-from-server");
    });
  });

  it("stores a failed assistant message when send fails", async () => {
    const connection = createConnection();
    mocks.loadClientState.mockReturnValue({
      ...EMPTY_STATE,
      connections: [connection],
      selectedConnectionId: connection.id,
    });
    mocks.sendChatMessage.mockRejectedValue(
      new ApiClientError("MISSING_TOKEN", "A2A request failed", 401),
    );

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => {
      expect(result.current.isReady).toBe(true);
    });

    await act(async () => {
      await result.current.sendMessage("Hello");
    });

    const assistant = result.current.visibleMessages.find((message) => message.role === "assistant");
    expect(assistant).toMatchObject({
      status: "failed",
      content: "A2A request failed",
      error: "A2A request failed",
      errorCode: "MISSING_TOKEN",
    });
  });

  it("sends the latest A2A context with a follow-up in the same session", async () => {
    const connection = createConnection();
    mocks.loadClientState.mockReturnValue({
      ...EMPTY_STATE,
      connections: [connection],
      sessions: [
        {
          id: "session-1",
          connectionId: connection.id,
          title: "Existing chat",
          createdAt: "2026-07-09T00:00:00.000Z",
          updatedAt: "2026-07-09T00:01:00.000Z",
        },
      ],
      messages: [
        {
          id: "assistant-1",
          sessionId: "session-1",
          role: "assistant",
          content: "Previous answer",
          status: "sent",
          createdAt: "2026-07-09T00:01:00.000Z",
          a2aContextId: "ctx-1",
        },
      ],
      selectedConnectionId: connection.id,
      selectedSessionId: "session-1",
    });
    mocks.sendChatMessage.mockImplementation(async ({ sessionId }: { sessionId: string }) => ({
      id: "assistant-2",
      sessionId,
      role: "assistant",
      content: "Follow-up answer",
      status: "sent",
      createdAt: "2026-07-09T00:02:00.000Z",
    } satisfies ChatMessage));

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => expect(result.current.isReady).toBe(true));
    await act(async () => {
      await result.current.sendMessage("Follow up");
    });

    expect(mocks.sendChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "session-1",
        message: "Follow up",
        contextId: "ctx-1",
      }),
    );
  });

  it("omits A2A context for the first message in a new session", async () => {
    const connection = createConnection();
    mocks.loadClientState.mockReturnValue({
      ...EMPTY_STATE,
      connections: [connection],
      selectedConnectionId: connection.id,
    });
    mocks.sendChatMessage.mockImplementation(async ({ sessionId }: { sessionId: string }) => ({
      id: "assistant-1",
      sessionId,
      role: "assistant",
      content: "First answer",
      status: "sent",
      createdAt: "2026-07-09T00:01:00.000Z",
    } satisfies ChatMessage));

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => expect(result.current.isReady).toBe(true));
    await act(async () => {
      await result.current.sendMessage("First message");
    });

    expect(mocks.sendChatMessage.mock.calls[0][0].contextId).toBeUndefined();
  });

  it("surfaces save failures and rethrows them to the modal", async () => {
    mocks.saveConnection.mockRejectedValueOnce(new Error("Save failed"));

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => expect(result.current.isReady).toBe(true));
    await act(async () => {
      await expect(
        result.current.saveConnectionAndDiscover({
          name: "Agent",
          baseUrl: "https://agent.example.com",
          authMode: "none",
        }),
      ).rejects.toThrow("Save failed");
    });
    expect(result.current.error).toMatchObject({ message: "Save failed" });
  });

  it("returns and stores both agent card representations on refresh", async () => {
    const connection = createConnection();
    mocks.loadClientState.mockReturnValue({
      ...EMPTY_STATE,
      connections: [connection],
      selectedConnectionId: connection.id,
    });

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => expect(result.current.isReady).toBe(true));

    let refreshed;
    await act(async () => {
      refreshed = await result.current.refreshAgentCard(connection);
    });

    expect(refreshed).toEqual(discovery);
    expect(result.current.state.connections[0]).toMatchObject({
      agentCard: discovery.agentCard,
      rawAgentCard: discovery.rawAgentCard,
      discoveryStatus: "available",
    });
  });

  it("marks discovery failed, exposes the error, and rejects refresh", async () => {
    const connection = createConnection({ discoveryStatus: "available" });
    mocks.loadClientState.mockReturnValue({
      ...EMPTY_STATE,
      connections: [connection],
      selectedConnectionId: connection.id,
    });
    mocks.fetchAgentCard.mockRejectedValueOnce(new Error("Discovery failed"));

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => expect(result.current.isReady).toBe(true));
    await act(async () => {
      await expect(result.current.refreshAgentCard(connection)).rejects.toThrow(
        "Discovery failed",
      );
    });

    expect(result.current.error).toMatchObject({
      message: "Discovery failed",
      connectionId: "conn-1",
    });
    expect(result.current.state.connections[0].discoveryStatus).toBe("failed");
  });

  it("keeps a connection when delete fails and exposes the error", async () => {
    const connection = createConnection();
    mocks.loadClientState.mockReturnValue({
      ...EMPTY_STATE,
      connections: [connection],
      selectedConnectionId: connection.id,
    });
    mocks.deleteConnection.mockRejectedValueOnce(new Error("Delete failed"));

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => expect(result.current.isReady).toBe(true));
    await act(async () => {
      await result.current.removeConnection(connection.id);
    });

    expect(result.current.state.connections).toContainEqual(connection);
    expect(result.current.error).toMatchObject({
      message: "Delete failed",
      connectionId: connection.id,
    });
  });

  it("retries a failed assistant response without duplicating the user message", async () => {
    const connection = createConnection();
    const session = {
      id: "session-1",
      connectionId: connection.id,
      title: "Retry chat",
      createdAt: "2026-07-09T00:00:00.000Z",
      updatedAt: "2026-07-09T00:01:00.000Z",
    };
    mocks.loadClientState.mockReturnValue({
      ...EMPTY_STATE,
      connections: [connection],
      sessions: [session],
      messages: [
        {
          id: "user-1",
          sessionId: session.id,
          role: "user",
          content: "Try this",
          status: "sent",
          createdAt: "2026-07-09T00:00:00.000Z",
        },
        {
          id: "assistant-failed",
          sessionId: session.id,
          role: "assistant",
          content: "Request failed",
          status: "failed",
          createdAt: "2026-07-09T00:01:00.000Z",
          error: "Request failed",
        },
      ],
      selectedConnectionId: connection.id,
      selectedSessionId: session.id,
    });
    mocks.sendChatMessage.mockResolvedValueOnce({
      id: "assistant-server",
      sessionId: session.id,
      role: "assistant",
      content: "Retry succeeded",
      status: "sent",
      createdAt: "2026-07-09T00:02:00.000Z",
    } satisfies ChatMessage);

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => expect(result.current.isReady).toBe(true));
    await act(async () => {
      await result.current.retryMessage("assistant-failed");
    });

    expect(mocks.sendChatMessage).toHaveBeenCalledTimes(1);
    expect(
      result.current.visibleMessages.filter((message) => message.role === "user"),
    ).toHaveLength(1);
    expect(
      result.current.visibleMessages.find((message) => message.id === "assistant-failed"),
    ).toMatchObject({
      status: "sent",
      content: "Retry succeeded",
    });
  });

  it("passes a typed token to authenticated discovery without persisting the connection", async () => {
    mocks.loadClientState.mockReturnValue(EMPTY_STATE);
    mocks.fetchAgentCard.mockResolvedValueOnce(discovery);

    const { useA2AClient } = await import("./useA2AClient");
    const { result } = renderHook(() => useA2AClient());

    await waitFor(() => expect(result.current.isReady).toBe(true));

    await expect(
      result.current.testConnection({
        name: "Temporary Agent",
        baseUrl: "https://temporary.example.com",
        authMode: "bearer",
        bearerToken: "typed-token",
        sendBearerTokenOnDiscovery: true,
      }),
    ).resolves.toEqual(discovery.agentCard);
    expect(mocks.fetchAgentCard).toHaveBeenCalledWith(
      expect.objectContaining({
        bearerToken: "typed-token",
        sendBearerTokenOnDiscovery: true,
      }),
    );
    expect(mocks.saveConnection).not.toHaveBeenCalled();
    expect(result.current.state.connections).toEqual([]);
  });
});
