import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentUIMessage } from "@/lib/agent/types";
import type { AgentSession, ChatMessage, ClientState, ConnectionMetadata, Session } from "@/lib/types";
import { A2AClientPage } from "./A2AClientPage";

const mocks = vi.hoisted(() => ({
  createSession: vi.fn(),
  dispatch: vi.fn(),
  refreshAgentCard: vi.fn(),
  removeConnection: vi.fn(),
  retryMessage: vi.fn(),
  saveConnectionAndDiscover: vi.fn(),
  sendMessage: vi.fn(),
  testConnection: vi.fn(),
}));

let currentClient: ReturnType<typeof createClient>;

vi.mock("@/hooks/useA2AClient", () => ({
  useA2AClient: () => currentClient,
}));

vi.mock("./AgentChatPane", () => ({
  AgentChatPane: ({
    eligibleCount,
    sessionId,
  }: {
    eligibleCount: number;
    sessionId: string;
  }) => (
    <div>
      Front-end agent chat {sessionId}; eligible: {eligibleCount}
    </div>
  ),
}));

function createConnection(overrides: Partial<ConnectionMetadata> = {}): ConnectionMetadata {
  return {
    id: "conn-1",
    name: "UiPath Web Search Agent",
    baseUrl: "https://agent-one.example.com",
    authMode: "bearer",
    hasToken: true,
    createdAt: "2026-07-09T00:00:00.000Z",
    updatedAt: "2026-07-09T00:00:00.000Z",
    ...overrides,
  };
}

function createSession(overrides: Partial<Session> = {}): Session {
  return {
    id: "session-1",
    connectionId: "conn-1",
    title: "Session One",
    createdAt: "2026-07-09T00:00:00.000Z",
    updatedAt: "2026-07-09T00:00:00.000Z",
    ...overrides,
  };
}

function createBaseClient() {
  const connections = [
    createConnection(),
    createConnection({
      id: "conn-2",
      name: "Second Agent",
      baseUrl: "https://agent-two.example.com",
      hasToken: false,
    }),
  ];
  const sessions = [
    createSession(),
    createSession({
      id: "session-2",
      title: "Session Two",
    }),
    createSession({
      id: "session-3",
      connectionId: "conn-2",
      title: "Second Agent Session",
    }),
  ];
  const state: ClientState = {
    connections,
    sessions,
    messages: [],
    selectedConnectionId: "conn-1",
    selectedSessionId: "session-1",
  };

  return {
    state,
    isReady: true,
    error: undefined as
      | { message: string; code: string; connectionId?: string }
      | undefined,
    selectedConnection: connections[0],
    selectedSession: sessions[0],
    visibleSessions: sessions.filter((session) => session.connectionId === "conn-1"),
    visibleMessages: [] as ChatMessage[],
    dispatch: mocks.dispatch,
    saveConnectionAndDiscover: mocks.saveConnectionAndDiscover,
    removeConnection: mocks.removeConnection,
    refreshAgentCard: mocks.refreshAgentCard,
    retryMessage: mocks.retryMessage,
    createSession: mocks.createSession,
    sendMessage: mocks.sendMessage,
    testConnection: mocks.testConnection,
  };
}

function createClient(overrides: Partial<ReturnType<typeof createBaseClient>> = {}) {
  return { ...createBaseClient(), ...overrides };
}

describe("A2AClientPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentClient = createClient();
  });

  it("renders the client shell", () => {
    render(<A2AClientPage />);

    expect(screen.getByText("A2A Client")).toBeInTheDocument();
    expect(screen.getAllByText("UiPath Web Search Agent").length).toBeGreaterThan(0);
    expect(screen.getByPlaceholderText("Message the selected agent")).toBeInTheDocument();
  });

  it("toggles into agent mode and creates an agent chat", async () => {
    const user = userEvent.setup();
    render(<A2AClientPage />);

    await user.click(screen.getByRole("switch", { name: "Agent mode" }));

    expect(mocks.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "agent-session.created",
        session: expect.objectContaining({ title: "New agent chat" }),
      }),
    );
    expect(mocks.dispatch).toHaveBeenCalledWith({
      type: "chat-mode.changed",
      mode: "agent",
    });
  });

  it("renders a persistent agent chat and counts only discovered connections", () => {
    const agentSession: AgentSession = {
      id: "agent-session-1",
      title: "Coordinated research",
      createdAt: "2026-07-13T00:00:00.000Z",
      updatedAt: "2026-07-13T00:00:00.000Z",
    };
    const base = createBaseClient();
    const available = createConnection({
      discoveryStatus: "available",
      agentCard: {
        name: "Research Agent",
        skills: [{ id: "research", name: "Research" }],
        capabilities: { streaming: true },
      },
    });
    const failed = createConnection({
      id: "conn-2",
      discoveryStatus: "failed",
      agentCard: undefined,
    });
    currentClient = createClient({
      ...base,
      state: {
        connections: [available, failed],
        sessions: base.state.sessions,
        messages: base.state.messages,
        chatMode: "agent",
        agentSessions: [agentSession],
        selectedAgentSessionId: agentSession.id,
        agentMessages: { [agentSession.id]: [] as AgentUIMessage[] },
      },
    });

    render(<A2AClientPage />);

    expect(screen.getByText("Agent chats")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Coordinated research" })).toBeInTheDocument();
    expect(screen.getByText(/Front-end agent chat agent-session-1; eligible: 1/)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Message the selected agent")).not.toBeInTheDocument();
  });

  it("dispatches connection and session selection and creates a new session for the selected connection", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<A2AClientPage />);

    await user.click(
      screen.getByRole("button", {
        name: "Second Agent https://agent-two.example.com",
      }),
    );
    expect(mocks.dispatch).toHaveBeenCalledWith({
      type: "connection.selected",
      connectionId: "conn-2",
    });

    currentClient = createClient({
      state: {
        ...currentClient.state,
        selectedConnectionId: "conn-2",
        selectedSessionId: "session-3",
      },
      selectedConnection: currentClient.state.connections[1],
      selectedSession: currentClient.state.sessions[2],
      visibleSessions: currentClient.state.sessions.filter((session) => session.connectionId === "conn-2"),
    });
    rerender(<A2AClientPage />);

    await user.click(screen.getByRole("button", { name: "Second Agent Session" }));
    expect(mocks.dispatch).toHaveBeenCalledWith({
      type: "session.selected",
      sessionId: "session-3",
    });

    await user.click(screen.getByRole("button", { name: /new session/i }));
    expect(mocks.createSession).toHaveBeenCalledWith("conn-2");
  });

  it("opens the edit modal with prefilled values and resets to a blank form for a new connection", async () => {
    const user = userEvent.setup();

    render(<A2AClientPage />);

    await user.click(screen.getAllByRole("button", { name: /edit connection/i })[0]);

    expect(screen.getByRole("heading", { name: "Agent connection" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("UiPath Web Search Agent");
    expect(screen.getByLabelText("Base URL")).toHaveValue("https://agent-one.example.com");
    expect(screen.getByLabelText("Bearer token")).toHaveAttribute("placeholder", "Encrypted token saved");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: /add connection/i }));

    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByLabelText("Base URL")).toHaveValue("");
    expect(screen.getByLabelText("Bearer token")).toHaveAttribute("placeholder", "");
  });

  it("disables the composer until a connection is selected and forwards sends through the coordinator", async () => {
    const user = userEvent.setup();
    currentClient = createClient({
      state: {
        ...createClient().state,
        selectedConnectionId: undefined,
        selectedSessionId: undefined,
      },
      selectedConnection: undefined,
      selectedSession: undefined,
      visibleSessions: [],
    });

    const { rerender } = render(<A2AClientPage />);

    const input = screen.getByPlaceholderText("Message the selected agent");
    const send = screen.getByRole("button", { name: "Submit" });

    expect(input).toBeDisabled();
    expect(send).toBeDisabled();

    currentClient = createClient();
    rerender(<A2AClientPage />);

    await user.type(screen.getByPlaceholderText("Message the selected agent"), "  Hello agent  ");
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(mocks.sendMessage).toHaveBeenCalledWith("Hello agent");
  });

  it("renders a page recovery error and opens the affected connection for editing", async () => {
    const user = userEvent.setup();
    currentClient = createClient({
      error: {
        message: "This agent requires a bearer token",
        code: "MISSING_TOKEN",
        connectionId: "conn-1",
      },
    });

    render(<A2AClientPage />);

    expect(screen.getByText("This agent requires a bearer token")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Edit affected connection" }),
    );
    expect(screen.getByLabelText("Name")).toHaveValue("UiPath Web Search Agent");
  });

  it("renders discovery success, failure, and last-checked status", () => {
    const available = createConnection({
      discoveryStatus: "available",
      lastCheckedAt: "2026-07-10T12:00:00.000Z",
      agentCard: { name: "Discovered Agent", skills: [] },
    });
    const failed = createConnection({
      id: "conn-2",
      name: "Failed Agent",
      discoveryStatus: "failed",
      lastCheckedAt: "2026-07-10T12:01:00.000Z",
    });
    currentClient = createClient({
      state: {
        connections: [available, failed],
        sessions: [],
        messages: [],
        selectedConnectionId: available.id,
      },
      selectedConnection: available,
      selectedSession: undefined,
      visibleSessions: [],
      visibleMessages: [],
    });

    render(<A2AClientPage />);

    expect(screen.getAllByText("Discovered").length).toBeGreaterThan(0);
    expect(screen.getByText("Discovery failed")).toBeInTheDocument();
    expect(screen.getAllByText(/Last checked/).length).toBeGreaterThan(0);
  });

  it("opens and closes the second connection agent card without changing selection", async () => {
    const user = userEvent.setup();

    render(<A2AClientPage />);

    await user.click(
      screen.getByRole("button", { name: "View agent card for Second Agent" }),
    );

    expect(
      screen.getByRole("dialog", { name: /agent card/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Agent card: Second Agent" }),
    ).toBeInTheDocument();
    expect(mocks.dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "connection.selected" }),
    );

    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(
      screen.queryByRole("dialog", { name: /agent card/i }),
    ).not.toBeInTheDocument();
  });

  it("refreshes the connection shown in the agent card modal", async () => {
    const user = userEvent.setup();

    render(<A2AClientPage />);

    await user.click(
      screen.getByRole("button", { name: "View agent card for Second Agent" }),
    );
    await user.click(screen.getByRole("button", { name: "Fetch agent card" }));

    expect(mocks.refreshAgentCard).toHaveBeenCalledWith(
      currentClient.state.connections[1],
    );
  });

  it("consumes refresh failures while keeping the client UI stable", async () => {
    const user = userEvent.setup();
    let rejectRefresh!: (reason: Error) => void;
    const refreshPromise = new Promise((_, reject) => {
      rejectRefresh = reject;
    });
    const catchSpy = vi.spyOn(refreshPromise, "catch");
    mocks.refreshAgentCard.mockReturnValueOnce(refreshPromise);

    render(<A2AClientPage />);

    await user.click(screen.getByRole("button", { name: "Refresh agent card" }));

    expect(mocks.refreshAgentCard).toHaveBeenCalledWith(currentClient.selectedConnection);
    expect(catchSpy).toHaveBeenCalledTimes(1);

    const consumedRefresh = catchSpy.mock.results[0].value;
    rejectRefresh(new Error("Discovery failed"));
    await expect(consumedRefresh).resolves.toBeUndefined();

    expect(screen.getByText("A2A Client")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Message the selected agent")).toBeInTheDocument();
  });
});
