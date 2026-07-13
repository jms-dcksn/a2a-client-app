import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AgentUIMessage } from "@/lib/agent/types";
import type { ClientState } from "@/lib/types";
import { extractRemoteContexts, useAgentSessions } from "./useAgentSessions";

const baseState: ClientState = {
  connections: [],
  sessions: [],
  messages: [],
  selectedConnectionId: "conn-1",
  selectedSessionId: "direct-session",
  chatMode: "direct",
  agentSessions: [],
  agentMessages: {},
};

describe("useAgentSessions", () => {
  it("creates an agent session when enabling agent mode", () => {
    const dispatch = vi.fn();
    const { result } = renderHook(() => useAgentSessions(baseState, dispatch));

    act(() => result.current.setMode("agent"));

    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: "agent-session.created",
      session: expect.objectContaining({ title: "New agent chat" }),
    });
    expect(dispatch).toHaveBeenNthCalledWith(2, {
      type: "chat-mode.changed",
      mode: "agent",
    });
  });

  it("does not replace direct selections when disabling agent mode", () => {
    const dispatch = vi.fn();
    const { result } = renderHook(() =>
      useAgentSessions(
        {
          ...baseState,
          chatMode: "agent",
          agentSessions: [
            {
              id: "agent-session-1",
              title: "Agent chat",
              createdAt: "2026-07-13T00:00:00.000Z",
              updatedAt: "2026-07-13T00:00:00.000Z",
            },
          ],
          selectedAgentSessionId: "agent-session-1",
        },
        dispatch,
      ),
    );

    act(() => result.current.setMode("direct"));

    expect(dispatch).toHaveBeenCalledWith({
      type: "chat-mode.changed",
      mode: "direct",
    });
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "connection.selected" }),
    );
  });

  it("saves messages through an explicit state action", () => {
    const dispatch = vi.fn();
    const messages: AgentUIMessage[] = [
      { id: "user-1", role: "user", parts: [{ type: "text", text: "Hello" }] },
    ];
    const { result } = renderHook(() => useAgentSessions(baseState, dispatch));

    act(() => result.current.saveMessages("agent-session-1", messages));

    expect(dispatch).toHaveBeenCalledWith({
      type: "agent-messages.saved",
      sessionId: "agent-session-1",
      messages,
    });
  });
});

describe("extractRemoteContexts", () => {
  it("keeps the latest valid context for each remote connection", () => {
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
              agentName: "Agent One",
              state: "completed",
              contextId: "context-old",
            },
          },
          {
            type: "data-delegation",
            id: "call-2",
            data: {
              delegationId: "call-2",
              connectionId: "conn-2",
              agentName: "Agent Two",
              state: "working",
              contextId: "context-two",
            },
          },
        ],
      },
      {
        id: "assistant-2",
        role: "assistant",
        parts: [
          {
            type: "data-delegation",
            id: "call-3",
            data: {
              delegationId: "call-3",
              connectionId: "conn-1",
              agentName: "Agent One",
              state: "artifact",
              contextId: "context-new",
            },
          },
        ],
      },
    ];

    expect(extractRemoteContexts(messages)).toEqual({
      "conn-1": "context-new",
      "conn-2": "context-two",
    });
  });
});
