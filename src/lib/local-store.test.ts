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
        },
      ],
      selectedConnectionId: "agent-1",
      selectedSessionId: "session-1",
    };

    saveClientState(localStorage, state);

    expect(localStorage.getItem("a2a-client-state")).not.toContain("Bearer");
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
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            bearerToken: "secret-token",
            injected: "ignore-me",
          },
        ],
        sessions: [],
        messages: [],
        selectedConnectionId: "agent-1",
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
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            discoveryStatus: "not_checked",
          },
        ],
        sessions: [],
        messages: [],
        selectedConnectionId: "agent-1",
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
