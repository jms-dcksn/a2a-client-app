import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerConfig: vi.fn(),
  readConnectionToken: vi.fn(),
}));

vi.mock("@/lib/server/env", () => ({
  getServerConfig: mocks.getServerConfig,
}));

vi.mock("@/lib/server/token-cookies", () => ({
  readConnectionToken: mocks.readConnectionToken,
}));

describe("POST /api/chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    mocks.getServerConfig.mockReturnValue({
      cookieSecret: "12345678901234567890123456789012",
      defaultAgent: {
        id: "default-uipath-web-search-agent",
        name: "Default Agent",
        baseUrl: "https://default.example.com",
      },
    });
  });

  it("reads the saved connection token and proxies the chat request", async () => {
    mocks.readConnectionToken.mockResolvedValue("secret-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            name: "Agent",
            supportedInterfaces: [
              {
                protocolBinding: "JSONRPC",
                url: "https://agent.example.com/rpc",
              },
            ],
            skills: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            result: {
              id: "task-1",
              contextId: "ctx-1",
              artifacts: [{ parts: [{ text: "Hello from agent" }] }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Agent",
            baseUrl: "https://agent.example.com/",
            authMode: "bearer",
            hasToken: true,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Hi",
        }),
      }),
    );

    expect(mocks.readConnectionToken).toHaveBeenCalledWith("conn-1");
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://agent.example.com/rpc",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer secret-token",
          "Content-Type": "application/json",
          "A2A-Version": "1.0",
        }),
      }),
    );
    expect(response.status).toBe(200);

    const body = await response.json();
    expect(body.message).toMatchObject({
      sessionId: "session-1",
      role: "assistant",
      content: "Hello from agent",
      status: "sent",
      a2aTaskId: "task-1",
      a2aContextId: "ctx-1",
    });
  });

  it("rejects bearer connections without a saved token", async () => {
    mocks.readConnectionToken.mockResolvedValue(undefined);
    vi.stubGlobal("fetch", vi.fn());

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-2",
            name: "Agent",
            baseUrl: "https://agent.example.com",
            authMode: "bearer",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Hi",
        }),
      }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "MISSING_TOKEN",
        message: "This agent requires a bearer token",
      },
    });
  });
});
