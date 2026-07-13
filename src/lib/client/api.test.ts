import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAgentCard, sendChatMessage } from "./api";

describe("client/api", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the normalized and raw agent cards unchanged", async () => {
    const discovery = {
      agentCard: { name: "Agent", skills: [] },
      rawAgentCard: {
        name: "Agent",
        capabilities: { streaming: false },
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(discovery), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const connection = {
      id: "conn-1",
      name: "Agent",
      baseUrl: "https://agent.example.com",
      authMode: "none" as const,
      hasToken: false,
      createdAt: "2026-07-09T00:00:00.000Z",
      updatedAt: "2026-07-09T00:00:00.000Z",
    };

    await expect(fetchAgentCard(connection)).resolves.toEqual(discovery);
    expect(fetch).toHaveBeenCalledWith("/api/agent-card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connection }),
    });
  });

  it("preserves structured route error details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: "MISSING_TOKEN",
              message: "This agent requires a bearer token",
            },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(
      sendChatMessage({
        connection: {
          id: "conn-1",
          name: "Agent",
          baseUrl: "https://agent.example.com",
          authMode: "bearer",
          hasToken: false,
          createdAt: "2026-07-09T00:00:00.000Z",
          updatedAt: "2026-07-09T00:00:00.000Z",
        },
        sessionId: "session-1",
        message: "Hello",
      }),
    ).rejects.toMatchObject({
      name: "ApiClientError",
      code: "MISSING_TOKEN",
      status: 401,
      message: "This agent requires a bearer token",
    });
  });
});
