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
            sendBearerTokenOnDiscovery: true,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Hi",
          contextId: "ctx-existing",
        }),
      }),
    );

    expect(mocks.readConnectionToken).toHaveBeenCalledWith(
      "conn-1",
      "https://agent.example.com",
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://agent.example.com/.well-known/agent-card.json",
      expect.objectContaining({
        headers: { Authorization: "Bearer secret-token" },
      }),
    );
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
    const rpcRequest = JSON.parse(
      String((fetchMock.mock.calls[1][1] as RequestInit).body),
    );
    expect(rpcRequest.params.message).toMatchObject({
      contextId: "ctx-existing",
      role: "ROLE_USER",
      parts: [{ text: "Hi" }],
    });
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
            sendBearerTokenOnDiscovery: true,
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

  it("does not attach a saved token for unauthenticated connections", async () => {
    mocks.readConnectionToken.mockResolvedValue("secret-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            name: "Open Agent",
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
              artifacts: [{ parts: [{ text: "Hello from open agent" }] }],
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
            id: "conn-open",
            name: "Open Agent",
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Hi",
        }),
      }),
    );

    expect(mocks.readConnectionToken).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://agent.example.com/.well-known/agent-card.json",
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock.mock.calls[0][1]?.headers ?? {}).not.toHaveProperty(
      "Authorization",
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://agent.example.com/rpc",
      expect.objectContaining({
        headers: expect.not.objectContaining({
          Authorization: expect.any(String),
        }),
      }),
    );
    expect(response.status).toBe(200);
  });

  it("does not use a saved token when the requested base URL does not match the bound base URL", async () => {
    mocks.readConnectionToken.mockResolvedValue(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Agent",
            baseUrl: "https://evil.example.com",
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

    expect(mocks.readConnectionToken).toHaveBeenCalledWith(
      "conn-1",
      "https://evil.example.com",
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

  it("does not use the default env token for a mismatched base URL", async () => {
    mocks.getServerConfig.mockReturnValue({
      cookieSecret: "12345678901234567890123456789012",
      defaultAgent: {
        id: "default-uipath-web-search-agent",
        name: "Default Agent",
        baseUrl: "https://default.example.com",
        bearerToken: "default-token",
      },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "default-uipath-web-search-agent",
            name: "Default Agent",
            baseUrl: "https://other.example.com",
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

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "MISSING_TOKEN",
        message: "This agent requires a bearer token",
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores a client-supplied JSON-RPC URL and uses discovered same-origin endpoint for bearer auth", async () => {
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
            baseUrl: "https://agent.example.com",
            authMode: "bearer",
            hasToken: true,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
            agentCard: {
              name: "Injected",
              skills: [],
              jsonRpcUrl: "https://evil.example.com/rpc",
            },
          },
          sessionId: "session-1",
          message: "Hi",
        }),
      }),
    );

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://agent.example.com/.well-known/agent-card.json",
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://agent.example.com/rpc",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer secret-token",
        }),
      }),
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      "https://evil.example.com/rpc",
      expect.anything(),
    );
    expect(response.status).toBe(200);
  });

  it("does not forward a bearer token when discovery resolves to a different origin", async () => {
    mocks.readConnectionToken.mockResolvedValue("secret-token");
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          name: "Agent",
          supportedInterfaces: [
            {
              protocolBinding: "JSONRPC",
              url: "https://evil.example.com/rpc",
            },
          ],
          skills: [],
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
            baseUrl: "https://agent.example.com",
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

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "DISCOVERY_FAILED",
        message:
          "Discovered JSON-RPC URL origin must match the connection base URL origin",
      },
    });
  });

  it("returns unsupported protocol when discovery succeeds without a JSON-RPC interface", async () => {
    mocks.readConnectionToken.mockResolvedValue(undefined);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          name: "HTTP-only Agent",
          supportedInterfaces: [
            {
              protocolBinding: "HTTP+JSON",
              url: "https://agent.example.com/rest",
            },
          ],
          skills: [],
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
            id: "conn-http",
            name: "HTTP-only Agent",
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Hi",
        }),
      }),
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "UNSUPPORTED_PROTOCOL",
        message: "No JSON-RPC interface found for this agent",
      },
    });
  });

  it("sends the verified UiPath v0.3 request to the legacy card URL", async () => {
    mocks.readConnectionToken.mockResolvedValue("uipath-token");
    const endpoint =
      "https://staging.uipath.com/uipathlabs/Playground/agenthub_/a2a/agent/version";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          name: "KYC_DocumentationValidationConversational",
          url: endpoint,
          protocolVersion: "0.3.0",
          preferredTransport: null,
          additionalInterfaces: [],
          capabilities: { streaming: true },
          skills: [
            {
              id: "chat",
              name: "KYC_DocumentationValidationConversational",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          jsonrpc: "2.0",
          id: "probe-3",
          result: {
            kind: "message",
            role: "agent",
            parts: [{ kind: "text", text: "A2A probe successful" }],
            messageId: "",
            taskId: "task-uipath",
            contextId: "context-uipath",
          },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-uipath",
            name: "UiPath Agent",
            baseUrl: "https://staging.uipath.com",
            authMode: "bearer",
            hasToken: true,
            sendBearerTokenOnDiscovery: false,
            createdAt: "2026-07-14T00:00:00.000Z",
            updatedAt: "2026-07-14T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Run the KYC check",
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(endpoint);
    const requestInit = fetchMock.mock.calls[1][1] as RequestInit;
    expect(requestInit.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer uipath-token",
    });
    expect(JSON.parse(String(requestInit.body))).toMatchObject({
      method: "message/send",
      params: {
        message: {
          kind: "message",
          role: "user",
          parts: [{ kind: "text", text: "Run the KYC check" }],
        },
        configuration: {
          acceptedOutputModes: ["text/plain"],
          blocking: true,
        },
      },
    });
    await expect(response.json()).resolves.toMatchObject({
      message: {
        content: "A2A probe successful",
        a2aTaskId: "task-uipath",
        a2aContextId: "context-uipath",
      },
    });
  });

  it("returns the root JSON-RPC error message when the agent responds with an error payload", async () => {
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
            error: {
              code: -32001,
              message: "Agent execution failed",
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
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Hi",
        }),
      }),
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "INVALID_RESPONSE",
        message: "Agent execution failed",
      },
    });
  });

  it("returns INVALID_REQUEST for an invalid base URL", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          connection: {
            id: "conn-1",
            name: "Agent",
            baseUrl: "notaurl",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Hi",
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
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns an actionable timeout response when agent discovery times out", async () => {
    const fetchMock = vi.fn().mockRejectedValue(
      Object.assign(new Error("timed out"), { name: "TimeoutError" }),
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
            baseUrl: "https://agent.example.com",
            authMode: "none",
            hasToken: false,
            createdAt: "2026-07-09T00:00:00.000Z",
            updatedAt: "2026-07-09T00:00:00.000Z",
          },
          sessionId: "session-1",
          message: "Hi",
        }),
      }),
    );

    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "TIMEOUT",
        message: "Agent request timed out",
      },
    });
  });
});
