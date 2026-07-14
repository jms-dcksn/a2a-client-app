import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveConnectionBearerToken: vi.fn(),
}));

vi.mock("@/lib/server/connection-auth", () => ({
  resolveConnectionBearerToken: mocks.resolveConnectionBearerToken,
}));

describe("POST /api/agent-card", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.resolveConnectionBearerToken.mockReset();
  });

  it("sends the bearer token when authenticated discovery is enabled", async () => {
    mocks.resolveConnectionBearerToken.mockResolvedValue("secret-token");
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ name: "Private Agent", skills: [] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent-card", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Private Agent",
            baseUrl: "https://agent.example.com",
            authMode: "bearer",
            hasToken: true,
            sendBearerTokenOnDiscovery: true,
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://agent.example.com/.well-known/agent-card.json",
      expect.objectContaining({
        headers: { Authorization: "Bearer secret-token" },
      }),
    );
  });

  it("returns MISSING_TOKEN before authenticated discovery without a token", async () => {
    mocks.resolveConnectionBearerToken.mockResolvedValue(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent-card", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Private Agent",
            baseUrl: "https://agent.example.com",
            authMode: "bearer",
            hasToken: false,
            sendBearerTokenOnDiscovery: true,
          },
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
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a normalized agent card from discovery", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            name: "Weather Agent",
            provider: { organization: "Acme" },
            supportedInterfaces: [
              {
                protocolBinding: "JSONRPC",
                url: "https://agent.example.com/rpc",
              },
            ],
            skills: [{ id: "forecast", name: "Forecast" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent-card", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Weather",
            baseUrl: "https://agent.example.com/",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
        }),
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      agentCard: {
        name: "Weather Agent",
        providerName: "Acme",
        description: undefined,
        version: undefined,
        jsonRpcUrl: "https://agent.example.com/rpc",
        jsonRpcProtocolVersion: "1.0",
        httpJsonUrl: undefined,
        skills: [{ id: "forecast", name: "Forecast", description: undefined }],
        capabilities: { streaming: false },
      },
      rawAgentCard: {
        name: "Weather Agent",
        provider: { organization: "Acme" },
        supportedInterfaces: [
          { protocolBinding: "JSONRPC", url: "https://agent.example.com/rpc" },
        ],
        skills: [{ id: "forecast", name: "Forecast" }],
      },
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://agent.example.com/.well-known/agent-card.json",
      expect.objectContaining({ method: "GET" }),
    );
    expect(vi.mocked(fetch).mock.calls[0][1]?.headers ?? {}).not.toHaveProperty(
      "Authorization",
    );
  });

  it("returns INVALID_REQUEST for an invalid base URL", async () => {
    vi.stubGlobal("fetch", vi.fn());

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent-card", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Weather",
            baseUrl: "notaurl",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
        }),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "INVALID_REQUEST",
        message: "Base URL must be absolute",
      },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["an array", [{ name: "Weather Agent" }]],
    ["a string", "Weather Agent"],
    ["a number", 42],
    ["null", null],
  ])("returns DISCOVERY_FAILED when discovery returns %s", async (_, payload) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent-card", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Weather",
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
        }),
      }),
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "DISCOVERY_FAILED",
        message: "Agent discovery returned invalid JSON: expected an object",
      },
    });
  });

  it("returns an actionable timeout response when discovery times out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(
        Object.assign(new Error("timed out"), { name: "TimeoutError" }),
      ),
    );

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent-card", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Weather",
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
        }),
      }),
    );

    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "TIMEOUT",
        message: "Agent discovery timed out",
      },
    });
  });
});
