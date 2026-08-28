import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createToolName } from "@/lib/agent/catalog";
import type { AgentUIMessage } from "@/lib/agent/types";
import { AgentChatPane } from "./AgentChatPane";

const mocks = vi.hoisted(() => ({
  useChat: vi.fn(),
  sendMessage: vi.fn(),
  regenerate: vi.fn(),
  stop: vi.fn(),
  clearError: vi.fn(),
}));

vi.mock("@ai-sdk/react", () => ({
  useChat: mocks.useChat,
}));

const connection = {
  id: "conn-1",
  name: "Research Agent",
  baseUrl: "https://agent.example.com",
  authMode: "none" as const,
  hasToken: false,
  createdAt: "2026-07-13T00:00:00.000Z",
  updatedAt: "2026-07-13T00:00:00.000Z",
  discoveryStatus: "available" as const,
};

function createPane(overrides: Record<string, unknown> = {}) {
  return (
    <AgentChatPane
      connections={[connection]}
      eligibleCount={1}
      initialMessages={[]}
      onEditConnection={vi.fn()}
      onMessagesChange={vi.fn()}
      remoteContexts={{ "conn-1": "context-1" }}
      sessionId="agent-session-1"
      {...overrides}
    />
  );
}

function renderPane(overrides: Record<string, unknown> = {}) {
  return render(createPane(overrides));
}

describe("AgentChatPane", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sendMessage.mockResolvedValue(undefined);
    mocks.regenerate.mockResolvedValue(undefined);
    mocks.stop.mockResolvedValue(undefined);
    mocks.useChat.mockReturnValue({
      messages: [],
      status: "ready",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });
  });

  it("throttles streamed chat updates to avoid exhausting React render depth", () => {
    renderPane();

    expect(mocks.useChat).toHaveBeenCalledWith(
      expect.objectContaining({ experimental_throttle: 50 }),
    );
  });

  it("does not dispatch parent persistence while a response is streaming", () => {
    const onMessagesChange = vi.fn();
    mocks.useChat.mockReturnValue({
      messages: [
        {
          id: "assistant-streaming",
          role: "assistant",
          parts: [{ type: "text", text: "Partial" }],
        },
      ],
      status: "streaming",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });

    renderPane({ onMessagesChange });

    expect(onMessagesChange).not.toHaveBeenCalled();
  });

  it("flushes the latest streaming response when the pane unmounts", () => {
    const onMessagesChange = vi.fn();
    const messages: AgentUIMessage[] = [
      {
        id: "assistant-streaming",
        role: "assistant",
        parts: [{ type: "text", text: "Latest partial response" }],
      },
    ];
    mocks.useChat.mockReturnValue({
      messages,
      status: "streaming",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });

    const view = renderPane({ onMessagesChange });
    expect(onMessagesChange).not.toHaveBeenCalled();

    view.unmount();

    expect(onMessagesChange).toHaveBeenCalledOnce();
    expect(onMessagesChange).toHaveBeenCalledWith("agent-session-1", messages);
  });

  it("persists the settled response after streaming completes", () => {
    const onMessagesChange = vi.fn();
    const streamingMessages: AgentUIMessage[] = [
      {
        id: "assistant-complete",
        role: "assistant",
        parts: [{ type: "text", text: "Part" }],
      },
    ];
    const settledMessages: AgentUIMessage[] = [
      {
        id: "assistant-complete",
        role: "assistant",
        parts: [{ type: "text", text: "Complete" }],
      },
    ];
    mocks.useChat.mockReturnValue({
      messages: streamingMessages,
      status: "streaming",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });

    const view = renderPane({ onMessagesChange });
    expect(onMessagesChange).not.toHaveBeenCalled();

    mocks.useChat.mockReturnValue({
      messages: settledMessages,
      status: "ready",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });
    view.rerender(createPane({ onMessagesChange }));

    expect(onMessagesChange).toHaveBeenCalledOnce();
    expect(onMessagesChange).toHaveBeenCalledWith("agent-session-1", settledMessages);
  });

  it("sends trimmed text with session, connections, and remote contexts", async () => {
    const user = userEvent.setup();
    renderPane();

    await user.type(screen.getByPlaceholderText("Message the front-end agent"), "  Research this  ");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(mocks.sendMessage).toHaveBeenCalledWith(
      { text: "Research this" },
      {
        body: {
          sessionId: "agent-session-1",
          connections: [connection],
          remoteContexts: { "conn-1": "context-1" },
        },
      },
    );
  });

  it("renders streamed text and delegation data parts", () => {
    const messages: AgentUIMessage[] = [
      {
        id: "assistant-1",
        role: "assistant",
        parts: [
          {
            type: "data-delegation",
            id: "call-1",
            data: {
              delegationId: "call-1",
              connectionId: "conn-1",
              agentName: "Research Agent",
              state: "working",
              detail: "Searching",
              protocol: "streaming",
            },
          },
          {
            type: "data-remote-response",
            id: "response-call-1",
            data: {
              delegationId: "call-1",
              connectionId: "conn-1",
              agentName: "Research Agent",
              text: "## Remote findings",
              state: "streaming",
            },
          },
          { type: "text", text: "I am reviewing the results." },
        ],
      },
    ];
    mocks.useChat.mockReturnValue({
      messages,
      status: "streaming",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });

    renderPane();

    expect(screen.getAllByText("Research Agent")).toHaveLength(2);
    expect(screen.getByRole("progressbar", {
      name: /Research Agent delegation progress: Working/i,
    })).toBeInTheDocument();
    const progress = screen.getByLabelText("Delegation to Research Agent");
    const remote = screen.getByRole("article", {
      name: "Response from Research Agent",
    });
    const frontEnd = screen.getByRole("article", { name: "Front-end agent" });
    expect(remote).toHaveTextContent("Remote findings");
    expect(screen.getByText("I am reviewing the results.")).toBeInTheDocument();
    expect(progress.compareDocumentPosition(remote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(remote.compareDocumentPosition(frontEnd) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(remote).not.toContainElement(frontEnd);
  });

  it("shows Stop while active and propagates cancellation", async () => {
    const user = userEvent.setup();
    mocks.useChat.mockReturnValue({
      messages: [],
      status: "submitted",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });
    renderPane();

    await user.click(screen.getByRole("button", { name: "Stop" }));

    expect(mocks.stop).toHaveBeenCalledTimes(1);
  });

  it("does not render an empty live remote response card", () => {
    mocks.useChat.mockReturnValue({
      messages: [{
        id: "assistant-empty",
        role: "assistant",
        parts: [{
          type: "data-remote-response",
          id: "response-empty",
          data: {
            delegationId: "call-empty",
            connectionId: "conn-1",
            agentName: "Research Agent",
            text: "",
            state: "streaming",
          },
        }],
      }],
      status: "streaming",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });

    renderPane();

    expect(screen.queryByRole("article", {
      name: "Response from Research Agent",
    })).not.toBeInTheDocument();
  });

  it("offers retry after an agent stream error", async () => {
    const user = userEvent.setup();
    mocks.useChat.mockReturnValue({
      messages: [],
      status: "error",
      error: new Error("Gateway unavailable"),
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });
    renderPane();

    expect(screen.getByText("Gateway unavailable")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(mocks.clearError).toHaveBeenCalledTimes(1);
    expect(mocks.regenerate).toHaveBeenCalledWith({
      body: {
        sessionId: "agent-session-1",
        connections: [connection],
        remoteContexts: { "conn-1": "context-1" },
      },
    });
  });
  it("renders a front-end agent tool call with the agent display name", () => {
    const carded = {
      ...connection,
      agentCard: { name: "Research Agent", skills: [] },
    };
    const toolName = createToolName("conn-1", "Research Agent", new Set());
    const messages: AgentUIMessage[] = [
      {
        id: "assistant-1",
        role: "assistant",
        parts: [
          {
            type: `tool-${toolName}`,
            toolCallId: "call-1",
            state: "output-available",
            input: { task: "Find the A2A spec" },
            output: "Found it.",
          },
        ],
      } as unknown as AgentUIMessage,
    ];
    mocks.useChat.mockReturnValue({
      messages,
      status: "ready",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });
    renderPane({ connections: [carded] });

    // The raw tool name must never leak into the UI.
    expect(screen.queryByText(toolName)).not.toBeInTheDocument();
    expect(screen.getByText("Research Agent")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("keeps a live status while a started turn has nothing to show yet", () => {
    // The assistant message exists before any renderable part arrives; the
    // turn must not look stalled during model reasoning.
    mocks.useChat.mockReturnValue({
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          parts: [{ type: "step-start" }],
        } as unknown as AgentUIMessage,
      ],
      status: "streaming",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });

    renderPane();

    expect(
      screen.getByText("The front-end agent is working..."),
    ).toBeInTheDocument();
  });

  it("names the remote agent while a delegation is in flight", () => {
    const carded = {
      ...connection,
      agentCard: { name: "Research Agent", skills: [] },
    };
    const toolName = createToolName("conn-1", "Research Agent", new Set());
    mocks.useChat.mockReturnValue({
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          parts: [
            {
              type: `tool-${toolName}`,
              toolCallId: "call-1",
              state: "input-available",
              input: { task: "Find the A2A spec" },
            },
          ],
        } as unknown as AgentUIMessage,
      ],
      status: "streaming",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });

    renderPane({ connections: [carded] });

    expect(
      screen.getByText("Delegating to Research Agent..."),
    ).toBeInTheDocument();
  });

  it("hides the tool call once its delegation timeline covers it", () => {
    const carded = {
      ...connection,
      agentCard: { name: "Research Agent", skills: [] },
    };
    const toolName = createToolName("conn-1", "Research Agent", new Set());
    mocks.useChat.mockReturnValue({
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          parts: [
            {
              type: `tool-${toolName}`,
              toolCallId: "call-1",
              state: "output-available",
              input: { task: "Find the A2A spec" },
              output: { ok: true, taskId: "6f1e5a20-task", contextId: "9c0b-ctx" },
            },
            {
              type: "data-delegation",
              id: "call-1",
              data: {
                connectionId: "conn-1",
                agentName: "Research Agent",
                delegationId: "call-1",
                state: "completed",
                protocol: "streaming",
              },
            },
          ],
        } as unknown as AgentUIMessage,
      ],
      status: "ready",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });

    renderPane({ connections: [carded] });

    // One card for the delegation, and no raw tool payload beside it.
    expect(
      screen.getAllByRole("region", { name: "Delegation to Research Agent" }),
    ).toHaveLength(1);
    expect(screen.queryByText(/6f1e5a20-task/)).not.toBeInTheDocument();
    expect(screen.queryByText(/9c0b-ctx/)).not.toBeInTheDocument();
  });

  it("shows a spinner while waiting for the first token", () => {
    mocks.useChat.mockReturnValue({
      messages: [],
      status: "submitted",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });
    renderPane();

    expect(
      screen.getByText("Contacting the front-end agent..."),
    ).toBeInTheDocument();
  });

  it("offers a copy action for a settled assistant response", () => {
    const messages: AgentUIMessage[] = [
      {
        id: "assistant-1",
        role: "assistant",
        parts: [{ type: "text", text: "The answer is 42." }],
      } as unknown as AgentUIMessage,
    ];
    mocks.useChat.mockReturnValue({
      messages,
      status: "ready",
      error: undefined,
      sendMessage: mocks.sendMessage,
      regenerate: mocks.regenerate,
      stop: mocks.stop,
      clearError: mocks.clearError,
    });
    renderPane();

    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });
});
