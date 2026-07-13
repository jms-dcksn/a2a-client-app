import { describe, expect, it } from "vitest";
import { clientReducer, createSessionTitle } from "./state";
import type { ClientState } from "@/lib/types";

const baseState: ClientState = {
  connections: [],
  sessions: [],
  messages: [],
};

describe("client state", () => {
  it("creates short session titles from user messages", () => {
    expect(createSessionTitle("Search the web for UiPath AgentHub updates")).toBe(
      "Search the web for UiPath AgentHub updates",
    );
    expect(createSessionTitle("   ")).toBe("New chat");
  });

  it("upserts a connection and selects it", () => {
    const state = clientReducer(baseState, {
      type: "connection.saved",
      connection: {
        id: "agent-1",
        name: "Agent One",
        baseUrl: "https://agent.example.com",
        authMode: "bearer",
        hasToken: true,
        createdAt: "2026-07-09T00:00:00.000Z",
        updatedAt: "2026-07-09T00:00:00.000Z",
      },
    });

    expect(state.connections).toHaveLength(1);
    expect(state.selectedConnectionId).toBe("agent-1");
  });

  it("removes sessions and messages when deleting a connection", () => {
    const state = clientReducer(
      {
        connections: [
          {
            id: "agent-1",
            name: "Agent One",
            baseUrl: "https://agent.example.com",
            authMode: "bearer",
            hasToken: true,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
        ],
        sessions: [
          {
            id: "session-1",
            connectionId: "agent-1",
            title: "Hello",
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
        ],
        messages: [
          {
            id: "message-1",
            sessionId: "session-1",
            role: "user",
            content: "Hello",
            status: "sent",
            createdAt: "2026-07-09T00:00:00.000Z",
          },
        ],
        selectedConnectionId: "agent-1",
        selectedSessionId: "session-1",
      },
      { type: "connection.deleted", connectionId: "agent-1" },
    );

    expect(state.connections).toEqual([]);
    expect(state.sessions).toEqual([]);
    expect(state.messages).toEqual([]);
    expect(state.selectedConnectionId).toBeUndefined();
    expect(state.selectedSessionId).toBeUndefined();
  });

  it("records deterministic discovery success and failure timestamps", () => {
    const state: ClientState = {
      connections: [
        {
          id: "agent-1",
          name: "Agent One",
          baseUrl: "https://agent.example.com",
          authMode: "none",
          hasToken: false,
          createdAt: "2026-07-09T00:00:00.000Z",
          updatedAt: "2026-07-09T00:00:00.000Z",
        },
      ],
      sessions: [],
      messages: [],
    };

    const discovered = clientReducer(state, {
      type: "agent-card.saved",
      connectionId: "agent-1",
      agentCard: { name: "Agent", skills: [] },
      rawAgentCard: { name: "Agent", capabilities: { streaming: false } },
      checkedAt: "2026-07-10T12:00:00.000Z",
    });

    expect(discovered.connections[0]).toMatchObject({
      rawAgentCard: { name: "Agent", capabilities: { streaming: false } },
      discoveryStatus: "available",
      lastCheckedAt: "2026-07-10T12:00:00.000Z",
    });

    const failed = clientReducer(state, {
      type: "agent-card.failed",
      connectionId: "agent-1",
      checkedAt: "2026-07-10T12:01:00.000Z",
    });

    expect(failed.connections[0]).toMatchObject({
      discoveryStatus: "failed",
      lastCheckedAt: "2026-07-10T12:01:00.000Z",
    });
  });

  it("keeps agent mode and agent sessions separate from direct selection", () => {
    const directState: ClientState = {
      ...baseState,
      chatMode: "direct",
      selectedConnectionId: "agent-1",
      selectedSessionId: "direct-session",
      agentSessions: [],
      agentMessages: {},
    };
    const agentSession = {
      id: "agent-session-1",
      title: "Front-end research",
      createdAt: "2026-07-13T00:00:00.000Z",
      updatedAt: "2026-07-13T00:00:00.000Z",
    };

    const withSession = clientReducer(directState, {
      type: "agent-session.created",
      session: agentSession,
    });
    const enabled = clientReducer(withSession, {
      type: "chat-mode.changed",
      mode: "agent",
    });
    const disabled = clientReducer(enabled, {
      type: "chat-mode.changed",
      mode: "direct",
    });

    expect(enabled).toMatchObject({
      chatMode: "agent",
      selectedAgentSessionId: "agent-session-1",
      selectedConnectionId: "agent-1",
      selectedSessionId: "direct-session",
    });
    expect(disabled).toMatchObject({
      chatMode: "direct",
      selectedConnectionId: "agent-1",
      selectedSessionId: "direct-session",
    });
  });

  it("saves and deletes messages with their agent session", () => {
    const state: ClientState = {
      ...baseState,
      agentSessions: [
        {
          id: "agent-session-1",
          title: "Agent chat",
          createdAt: "2026-07-13T00:00:00.000Z",
          updatedAt: "2026-07-13T00:00:00.000Z",
        },
      ],
      selectedAgentSessionId: "agent-session-1",
      agentMessages: {},
    };
    const messages = [
      { id: "user-1", role: "user" as const, parts: [{ type: "text" as const, text: "Hi" }] },
    ];

    const saved = clientReducer(state, {
      type: "agent-messages.saved",
      sessionId: "agent-session-1",
      messages,
    });
    const deleted = clientReducer(saved, {
      type: "agent-session.deleted",
      sessionId: "agent-session-1",
    });

    expect(saved.agentMessages?.["agent-session-1"]).toEqual(messages);
    expect(deleted.agentSessions).toEqual([]);
    expect(deleted.agentMessages).toEqual({});
    expect(deleted.selectedAgentSessionId).toBeUndefined();
  });
});
