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
        },
      ],
      selectedConnectionId: "agent-1",
      selectedSessionId: "session-1",
    };

    saveClientState(localStorage, state);

    expect(localStorage.getItem("a2a-client-state")).not.toContain("Bearer");
    expect(loadClientState(localStorage)).toEqual(state);
  });
});
