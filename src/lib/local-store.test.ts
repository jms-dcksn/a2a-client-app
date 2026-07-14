import { beforeEach, describe, expect, it } from "vitest";
import { getDefaultConnection } from "./defaults";
import { loadClientState, saveClientState } from "./local-store";
import type { ClientState } from "./types";

describe("local-store", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns a default connection when storage is empty", () => {
    const state = loadClientState(localStorage);

    expect(state.connections).toEqual([getDefaultConnection()]);
    expect(state.sessions).toEqual([]);
    expect(state.messages).toEqual([]);
    expect(state.selectedConnectionId).toBe("default-uipath-web-search-agent");
    expect(state.chatMode).toBe("direct");
    expect(state.agentSessions).toEqual([]);
    expect(state.agentMessages).toEqual({});
  });

  it("round-trips sanitized agent sessions and message parts", () => {
    const state = loadClientState(localStorage);
    state.chatMode = "agent";
    state.agentSessions = [
      {
        id: "agent-session-1",
        title: "Research request",
        createdAt: "2026-07-13T00:00:00.000Z",
        updatedAt: "2026-07-13T00:01:00.000Z",
      },
    ];
    state.selectedAgentSessionId = "agent-session-1";
    state.agentMessages = {
      "agent-session-1": [
        { id: "user-1", role: "user", parts: [{ type: "text", text: "Research this" }] },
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
                state: "completed",
                taskId: "task-1",
                contextId: "context-1",
                remoteText: "Remote answer",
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
                text: "## Remote answer",
                state: "complete",
              },
            },
            { type: "text", text: "Synthesized answer" },
          ],
        },
      ],
    };

    saveClientState(localStorage, state);

    expect(loadClientState(localStorage)).toMatchObject({
      chatMode: "agent",
      selectedAgentSessionId: "agent-session-1",
      agentSessions: state.agentSessions,
      agentMessages: state.agentMessages,
    });
  });

  it("bounds valid remote responses and drops malformed ones", () => {
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [],
        sessions: [],
        messages: [],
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
        agentMessages: {
          "agent-session-1": [
            {
              id: "assistant-1",
              role: "assistant",
              parts: [
                {
                  type: "data-remote-response",
                  id: `response-${"x".repeat(250)}`,
                  data: {
                    delegationId: "d".repeat(250),
                    connectionId: "c".repeat(250),
                    agentName: "a".repeat(250),
                    text: "x".repeat(25_000),
                    state: "streaming",
                    authorization: "Bearer hidden",
                  },
                },
                {
                  type: "data-remote-response",
                  id: "response-empty",
                  data: {
                    delegationId: "empty",
                    connectionId: "conn-1",
                    agentName: "Agent",
                    text: "",
                    state: "complete",
                  },
                },
                {
                  type: "data-remote-response",
                  id: "response-invalid",
                  data: {
                    delegationId: "invalid",
                    connectionId: "conn-1",
                    agentName: "Agent",
                    text: "drop me",
                    state: "unknown",
                  },
                },
              ],
            },
          ],
        },
      }),
    );

    const loaded = loadClientState(localStorage);
    const parts = loaded.agentMessages?.["agent-session-1"]?.[0]?.parts || [];
    const serialized = JSON.stringify(parts);

    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({
      type: "data-remote-response",
      id: expect.stringMatching(/^response-/),
      data: {
        delegationId: "d".repeat(200),
        connectionId: "c".repeat(200),
        agentName: "a".repeat(200),
        text: "x".repeat(20_000),
        state: "streaming",
      },
    });
    expect(serialized).not.toContain("drop me");
    expect(serialized).not.toContain("Bearer hidden");
  });

  it("bounds and filters persisted delegation histories", () => {
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [],
        sessions: [],
        messages: [],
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
        agentMessages: {
          "agent-session-1": [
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
                    state: "completed",
                    progressStates: [
                      "delegated",
                      "unknown",
                      "working",
                      "completed",
                    ],
                    rawEvents: Array.from({ length: 55 }, (_, sequence) => ({
                      sequence,
                      authorization: "Bearer hidden",
                      nested: {
                        apiKey: "api-key-hidden",
                        value: "visible",
                      },
                    })),
                  },
                },
              ],
            },
          ],
        },
      }),
    );

    const loaded = loadClientState(localStorage);
    const part = loaded.agentMessages?.["agent-session-1"]?.[0]?.parts[0];

    expect(part).toMatchObject({
      type: "data-delegation",
      data: {
        progressStates: ["delegated", "working", "completed"],
        rawEvents: expect.any(Array),
      },
    });
    if (part?.type === "data-delegation") {
      expect(part.data.rawEvents).toHaveLength(50);
      expect(JSON.stringify(part.data.rawEvents)).not.toMatch(
        /Bearer hidden|api-key-hidden/,
      );
    }
  });

  it("drops unsafe and malformed agent message data", () => {
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [],
        sessions: [],
        messages: [],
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
        agentMessages: {
          "agent-session-1": [
            {
              id: "assistant-1",
              role: "assistant",
              parts: [
                { type: "text", text: "X".repeat(25_000) },
                {
                  type: "data-delegation",
                  id: "call-1",
                  data: {
                    delegationId: "call-1",
                    connectionId: "conn-1",
                    agentName: "Agent",
                    state: "completed",
                    contextId: "context-1",
                    authorization: "Bearer secret-value",
                    cookie: "secret-cookie",
                  },
                },
                {
                  type: "tool-delegate_agent",
                  toolCallId: "call-1",
                  state: "output-available",
                  input: { task: "Research", apiKey: "secret-key" },
                  output: { text: "Safe", bearerToken: "secret-token" },
                },
                { type: "data-injected", data: { secret: "bad" } },
              ],
            },
          ],
        },
      }),
    );

    const state = loadClientState(localStorage);
    const serialized = JSON.stringify(state.agentMessages);

    expect(state.agentMessages?.["agent-session-1"][0].parts[0]).toEqual({
      type: "text",
      text: "X".repeat(20_000),
    });
    expect(serialized).toContain("context-1");
    expect(serialized).toContain("Research");
    expect(serialized).toContain("Safe");
    expect(serialized).not.toContain("secret-value");
    expect(serialized).not.toContain("secret-cookie");
    expect(serialized).not.toContain("secret-key");
    expect(serialized).not.toContain("secret-token");
    expect(serialized).not.toContain("data-injected");
  });

  it("round-trips non-secret client state", () => {
    const rawAgentCard = {
      name: "Agent One",
      provider: { organization: "Acme" },
      skills: [{ id: "search", name: "Search" }],
    };
    const state: ClientState = {
      connections: [
        {
          id: "agent-1",
          name: "Agent One",
          baseUrl: "https://agent.example.com",
          authMode: "bearer",
          hasToken: true,
          sendBearerTokenOnDiscovery: true,
          createdAt: "2026-07-09T00:00:00.000Z",
          updatedAt: "2026-07-09T00:00:00.000Z",
          agentCard: undefined,
          rawAgentCard,
          discoveryStatus: "not_checked",
          lastCheckedAt: undefined,
        },
      ],
      sessions: [
        {
          id: "session-1",
          connectionId: "agent-1",
          title: "First chat",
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
          a2aTaskId: undefined,
          a2aContextId: undefined,
          error: undefined,
          errorCode: undefined,
        },
      ],
      selectedConnectionId: "agent-1",
      selectedSessionId: "session-1",
      chatMode: "direct",
      agentSessions: [],
      agentMessages: {},
      selectedAgentSessionId: undefined,
    };

    saveClientState(localStorage, state);

    expect(localStorage.getItem("a2a-client-state")).not.toContain("Bearer hidden");
    expect(loadClientState(localStorage)).toEqual(state);
  });

  it("drops secret and unknown connection fields when loading stored state", () => {
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [
          {
            id: "agent-1",
            name: "Agent One",
            baseUrl: "https://agent.example.com",
            authMode: "bearer",
            hasToken: true,
            sendBearerTokenOnDiscovery: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            bearerToken: "secret-token",
            injected: "ignore-me",
          },
        ],
        sessions: [],
        messages: [],
        selectedConnectionId: "agent-1",
        chatMode: "direct",
        agentSessions: [],
        agentMessages: {},
      }),
    );

    const state = loadClientState(localStorage);

    expect(state.connections).toEqual([
      {
        id: "agent-1",
        name: "Agent One",
        baseUrl: "https://agent.example.com",
        authMode: "bearer",
        hasToken: true,
        sendBearerTokenOnDiscovery: false,
        createdAt: "2026-07-09T00:00:00.000Z",
        updatedAt: "2026-07-09T00:00:00.000Z",
        agentCard: undefined,
        discoveryStatus: "not_checked",
        lastCheckedAt: undefined,
      },
    ]);
    expect(JSON.stringify(state)).not.toContain("secret-token");
    expect(JSON.stringify(state)).not.toContain("ignore-me");
  });

  it("drops secret and unknown connection fields when saving state", () => {
    saveClientState(localStorage, {
      connections: [
        {
          id: "agent-1",
          name: "Agent One",
          baseUrl: "https://agent.example.com",
          authMode: "bearer",
          hasToken: true,
          createdAt: "2026-07-09T00:00:00.000Z",
          updatedAt: "2026-07-09T00:00:00.000Z",
          bearerToken: "secret-token",
          injected: "ignore-me",
        } as ClientState["connections"][number],
      ],
      sessions: [],
      messages: [],
      selectedConnectionId: "agent-1",
      selectedSessionId: undefined,
    });

    expect(localStorage.getItem("a2a-client-state")).toBe(
      JSON.stringify({
        connections: [
          {
            id: "agent-1",
            name: "Agent One",
            baseUrl: "https://agent.example.com",
            authMode: "bearer",
            hasToken: true,
            sendBearerTokenOnDiscovery: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            discoveryStatus: "not_checked",
          },
        ],
        sessions: [],
        messages: [],
        selectedConnectionId: "agent-1",
        chatMode: "direct",
        agentSessions: [],
        agentMessages: {},
      }),
    );
  });

  it("migrates a stored connection with an agent card to available discovery", () => {
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [
          {
            id: "agent-1",
            name: "Agent One",
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            agentCard: { name: "Agent One", skills: [] },
          },
        ],
        sessions: [],
        messages: [],
      }),
    );

    const loaded = loadClientState(localStorage);

    expect(loaded.connections[0]).toMatchObject({
      discoveryStatus: "available",
    });
    expect(loaded.connections[0].rawAgentCard).toBeUndefined();
  });

  it("preserves only supported normalized A2A protocol versions", () => {
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [
          {
            id: "agent-v03",
            name: "UiPath Agent",
            baseUrl: "https://staging.uipath.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            agentCard: {
              name: "UiPath Agent",
              skills: [],
              jsonRpcUrl: "https://staging.uipath.com/agenthub_/a2a/agent/version",
              jsonRpcProtocolVersion: "0.3",
            },
          },
          {
            id: "agent-unknown",
            name: "Unknown Agent",
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            agentCard: {
              name: "Unknown Agent",
              skills: [],
              jsonRpcUrl: "https://agent.example.com/rpc",
              jsonRpcProtocolVersion: "2.0",
            },
          },
        ],
        sessions: [],
        messages: [],
      }),
    );

    const loaded = loadClientState(localStorage);

    expect(loaded.connections[0].agentCard?.jsonRpcProtocolVersion).toBe("0.3");
    expect(loaded.connections[1].agentCard?.jsonRpcProtocolVersion).toBeUndefined();
  });

  it.each([
    ["array", [{ name: "Agent One" }]],
    ["string", "Agent One"],
    ["null", null],
  ])("drops %s raw agent-card values when loading", (_, rawAgentCard) => {
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [
          {
            id: "agent-1",
            name: "Agent One",
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            rawAgentCard,
          },
        ],
        sessions: [],
        messages: [],
      }),
    );

    expect(loadClientState(localStorage).connections[0].rawAgentCard).toBeUndefined();
  });

  it("migrates a stored connection without an agent card to not checked", () => {
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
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
      }),
    );

    const loaded = loadClientState(localStorage);

    expect(loaded.connections[0]).toMatchObject({
      discoveryStatus: "not_checked",
    });
  });

  it("uses the runtime default when storage is empty", () => {
    const runtimeDefault = {
      ...getDefaultConnection(),
      name: "Environment Agent",
      baseUrl: "https://environment.example.com",
      hasToken: true,
    };

    const loaded = loadClientState(localStorage, runtimeDefault);

    expect(loaded.connections[0]).toMatchObject({
      id: "default-uipath-web-search-agent",
      name: "Environment Agent",
      baseUrl: "https://environment.example.com",
      hasToken: true,
    });
  });

  it("retains the raw agent card when the runtime default keeps the same base URL", () => {
    const rawAgentCard = {
      name: "Environment Agent",
      skills: [{ id: "search", name: "Search" }],
    };
    const storedDefault = {
      ...getDefaultConnection(),
      rawAgentCard,
      discoveryStatus: "available" as const,
    };
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [storedDefault],
        sessions: [],
        messages: [],
      }),
    );
    const runtimeDefault = {
      ...getDefaultConnection(),
      name: "Environment Agent",
      hasToken: true,
    };

    const loaded = loadClientState(localStorage, runtimeDefault);

    expect(loaded.connections[0].baseUrl).toBe(runtimeDefault.baseUrl);
    expect(loaded.connections[0].rawAgentCard).toEqual(rawAgentCard);
  });

  it("retains authenticated discovery when the runtime default keeps the same base URL", () => {
    const storedDefault = {
      ...getDefaultConnection(),
      sendBearerTokenOnDiscovery: true,
    };
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [storedDefault],
        sessions: [],
        messages: [],
      }),
    );

    const loaded = loadClientState(localStorage, getDefaultConnection());

    expect(loaded.connections[0].sendBearerTokenOnDiscovery).toBe(true);
  });

  it("merges a changed runtime default without removing custom connections", () => {
    const storedDefault = {
      ...getDefaultConnection(),
      agentCard: { name: "Old Agent", skills: [] },
      rawAgentCard: {
        name: "Agent One",
        provider: { organization: "Acme" },
        skills: [{ id: "search", name: "Search" }],
      },
      discoveryStatus: "available" as const,
      lastCheckedAt: "2026-07-10T00:00:00.000Z",
    };
    localStorage.setItem(
      "a2a-client-state",
      JSON.stringify({
        connections: [
          storedDefault,
          {
            id: "custom-agent",
            name: "Custom Agent",
            baseUrl: "https://custom.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
        ],
        sessions: [],
        messages: [],
      }),
    );
    const runtimeDefault = {
      ...getDefaultConnection(),
      name: "Environment Agent",
      baseUrl: "https://environment.example.com",
      hasToken: true,
    };

    const loaded = loadClientState(localStorage, runtimeDefault);

    expect(loaded.connections).toHaveLength(2);
    expect(loaded.connections[0]).toMatchObject({
      name: "Environment Agent",
      baseUrl: "https://environment.example.com",
      hasToken: true,
      discoveryStatus: "not_checked",
    });
    expect(loaded.connections[0].agentCard).toBeUndefined();
    expect(loaded.connections[0].rawAgentCard).toBeUndefined();
    expect(loaded.connections[0].lastCheckedAt).toBeUndefined();
    expect(loaded.connections[1]).toMatchObject({
      id: "custom-agent",
      name: "Custom Agent",
    });
  });
});
