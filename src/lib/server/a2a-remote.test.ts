import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectionMetadata } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  getServerConfig: vi.fn(),
  readConnectionToken: vi.fn(),
}));

vi.mock("@/lib/server/env", () => ({
  getOrchestratorConfig: () => ({ remoteTimeoutMs: 120_000 }),
  getServerConfig: mocks.getServerConfig,
}));

vi.mock("@/lib/server/token-cookies", () => ({
  readConnectionToken: mocks.readConnectionToken,
}));

import { discoverRemoteAgent, sendRemoteTask } from "./a2a-remote";

function connection(overrides: Partial<ConnectionMetadata> = {}): ConnectionMetadata {
  return {
    id: "conn-1",
    name: "Research Agent",
    baseUrl: "https://agent.example.com",
    authMode: "bearer",
    hasToken: true,
    sendBearerTokenOnDiscovery: false,
    createdAt: "2026-07-13T00:00:00.000Z",
    updatedAt: "2026-07-13T00:00:00.000Z",
    ...overrides,
  };
}

function sseResponse(events: unknown[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("A2A remote transport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    mocks.getServerConfig.mockReturnValue({
      defaultAgent: {
        id: "default-agent",
        baseUrl: "https://default.example.com",
      },
    });
    mocks.readConnectionToken.mockResolvedValue("remote-secret");
  });

  it("discovers a fresh same-origin card and resolves its server token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          name: "Fresh Agent",
          capabilities: { streaming: true },
          skills: [{ id: "research", name: "Research" }],
          supportedInterfaces: [
            {
              protocolBinding: "JSONRPC",
              url: "https://agent.example.com/custom-rpc",
            },
          ],
        }),
      ),
    );

    const agent = await discoverRemoteAgent(
      connection({ sendBearerTokenOnDiscovery: true }),
    );

    expect(agent.card.name).toBe("Fresh Agent");
    expect(agent.card.capabilities?.streaming).toBe(true);
    expect(agent.jsonRpcEndpoint).toEqual({
      url: "https://agent.example.com/custom-rpc",
      protocolVersion: "1.0",
    });
    expect(agent.bearerToken).toBe("remote-secret");
    expect(mocks.readConnectionToken).toHaveBeenCalledWith(
      "conn-1",
      "https://agent.example.com",
    );
    expect(fetch).toHaveBeenCalledWith(
      "https://agent.example.com/.well-known/agent-card.json",
      expect.objectContaining({
        headers: { Authorization: "Bearer remote-secret" },
      }),
    );
  });

  it("discovers the verified UiPath v0.3 top-level JSON-RPC endpoint", async () => {
    const endpoint =
      "https://agent.example.com/tenant/agenthub_/a2a/agent/version";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          name: "KYC_DocumentationValidationConversational",
          url: endpoint,
          protocolVersion: "0.3.0",
          preferredTransport: null,
          additionalInterfaces: [],
          capabilities: { streaming: true },
          skills: [{ id: "chat", name: "KYC chat" }],
        }),
      ),
    );

    const agent = await discoverRemoteAgent(connection());

    expect(agent.jsonRpcEndpoint).toEqual({
      url: endpoint,
      protocolVersion: "0.3",
    });
  });

  it("rejects authenticated discovery before fetching when no token is available", async () => {
    mocks.readConnectionToken.mockResolvedValue(undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      discoverRemoteAgent(
        connection({
          authMode: "none",
          hasToken: false,
          sendBearerTokenOnDiscovery: true,
        }),
      ),
    ).rejects.toMatchObject({ code: "MISSING_TOKEN" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("omits the bearer token from discovery when authentication is disabled", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        name: "Public Card Agent",
        skills: [],
        supportedInterfaces: [
          {
            protocolBinding: "JSONRPC",
            url: "https://agent.example.com/rpc",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await discoverRemoteAgent(connection());

    expect(fetchMock).toHaveBeenCalledWith(
      "https://agent.example.com/.well-known/agent-card.json",
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock.mock.calls[0][1]?.headers ?? {}).not.toHaveProperty(
      "Authorization",
    );
  });

  it("rejects a discovered JSON-RPC interface on another origin", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          name: "Injected Agent",
          skills: [],
          supportedInterfaces: [
            { protocolBinding: "JSONRPC", url: "https://evil.example.com/rpc" },
          ],
        }),
      ),
    );

    await expect(discoverRemoteAgent(connection())).rejects.toThrow(
      "Discovered JSON-RPC URL origin must match",
    );
  });

  it("uses SendStreamingMessage and emits genuine A2A progress", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        {
          result: {
            task: {
              id: "task-1",
              contextId: "context-1",
              status: { state: "TASK_STATE_SUBMITTED" },
            },
          },
        },
        {
          result: {
            statusUpdate: {
              taskId: "task-1",
              contextId: "context-1",
              status: {
                state: "TASK_STATE_WORKING",
                message: { parts: [{ text: "Searching sources" }] },
              },
              final: false,
            },
          },
        },
        {
          result: {
            artifactUpdate: {
              taskId: "task-1",
              contextId: "context-1",
              artifact: { parts: [{ text: "Final remote answer" }] },
              lastChunk: true,
            },
          },
        },
        {
          result: {
            statusUpdate: {
              taskId: "task-1",
              contextId: "context-1",
              status: { state: "TASK_STATE_COMPLETED" },
              final: true,
            },
          },
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onEvent = vi.fn();

    const result = await sendRemoteTask({
      agent: {
        connection: connection(),
        card: {
          name: "Research Agent",
          skills: [],
          capabilities: { streaming: true },
          jsonRpcUrl: "https://agent.example.com/rpc",
        },
        jsonRpcEndpoint: {
          url: "https://agent.example.com/rpc",
          protocolVersion: "1.0",
        },
        bearerToken: "remote-secret",
      },
      task: "Research A2A streaming",
      contextId: "existing-context",
      onEvent,
    });

    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(request).toMatchObject({
      method: "SendStreamingMessage",
      params: { message: { contextId: "existing-context" } },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://agent.example.com/rpc",
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: "text/event-stream",
          Authorization: "Bearer remote-secret",
          "A2A-Version": "1.0",
        }),
      }),
    );
    expect(onEvent.mock.calls.map(([event]) => event.state)).toEqual([
      "submitted",
      "working",
      "artifact",
      "completed",
    ]);
    const emitted = onEvent.mock.calls.map(([event]) => event);
    expect(emitted.at(-1)?.rawEvents).toEqual([
      expect.objectContaining({
        result: expect.objectContaining({ task: expect.any(Object) }),
      }),
      expect.objectContaining({
        result: expect.objectContaining({ statusUpdate: expect.any(Object) }),
      }),
      expect.objectContaining({
        result: expect.objectContaining({ artifactUpdate: expect.any(Object) }),
      }),
      expect.objectContaining({
        result: expect.objectContaining({ statusUpdate: expect.any(Object) }),
      }),
    ]);
    expect(result).toEqual({
      text: "Final remote answer",
      taskId: "task-1",
      contextId: "context-1",
      terminalState: "completed",
      protocol: "streaming",
    });
  });

  it("uses message/stream and parses direct UiPath v0.3 stream results", async () => {
    const endpoint =
      "https://agent.example.com/tenant/agenthub_/a2a/agent/version";
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        {
          jsonrpc: "2.0",
          result: {
            kind: "task",
            id: "task-v03",
            contextId: "context-v03",
            status: { state: "submitted" },
          },
        },
        {
          jsonrpc: "2.0",
          result: {
            kind: "status-update",
            taskId: "task-v03",
            contextId: "context-v03",
            status: {
              state: "working",
              message: {
                kind: "message",
                parts: [{ kind: "text", text: "Checking documents" }],
              },
            },
            final: false,
          },
        },
        {
          jsonrpc: "2.0",
          result: {
            kind: "artifact-update",
            taskId: "task-v03",
            contextId: "context-v03",
            artifact: {
              parts: [{ kind: "text", text: "KYC documents are valid" }],
            },
            append: true,
            lastChunk: true,
          },
        },
        {
          jsonrpc: "2.0",
          result: {
            kind: "status-update",
            taskId: "task-v03",
            contextId: "context-v03",
            status: {
              state: "completed",
              message: {
                kind: "message",
                parts: [{ kind: "text", text: "Completed" }],
              },
            },
            final: true,
          },
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onEvent = vi.fn();

    const result = await sendRemoteTask({
      agent: {
        connection: connection(),
        card: {
          name: "UiPath Agent",
          skills: [],
          capabilities: { streaming: true },
          jsonRpcUrl: endpoint,
          jsonRpcProtocolVersion: "0.3",
        },
        jsonRpcEndpoint: { url: endpoint, protocolVersion: "0.3" },
        bearerToken: "remote-secret",
      },
      task: "Validate KYC documents",
      contextId: "existing-context",
      onEvent,
    });

    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect(requestInit.headers).toEqual({
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      Authorization: "Bearer remote-secret",
    });
    expect(JSON.parse(String(requestInit.body))).toMatchObject({
      method: "message/stream",
      params: {
        message: {
          kind: "message",
          contextId: "existing-context",
          parts: [{ kind: "text", text: "Validate KYC documents" }],
        },
        configuration: { acceptedOutputModes: ["text/plain"] },
      },
    });
    expect(onEvent.mock.calls.map(([event]) => event.state)).toEqual([
      "submitted",
      "working",
      "artifact",
      "completed",
    ]);
    expect(onEvent.mock.calls[1][0]).toEqual(expect.objectContaining({
      state: "working",
      responseText: "Checking documents",
      detail: undefined,
    }));
    expect(onEvent.mock.calls[2][0]).toEqual(expect.objectContaining({
      state: "artifact",
      responseText: "KYC documents are valid",
      responseAppend: true,
    }));
    expect(onEvent.mock.calls[3][0]).toEqual(expect.objectContaining({
      state: "completed",
      responseText: "Completed",
      responseSource: "status",
    }));
    expect(result).toEqual({
      text: "KYC documents are valid",
      taskId: "task-v03",
      contextId: "context-v03",
      terminalState: "completed",
      protocol: "streaming",
    });
  });

  it("uses unary SendMessage without fabricated remote progress", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        result: {
          task: {
            id: "task-unary",
            contextId: "context-unary",
            artifacts: [{ parts: [{ text: "Unary answer" }] }],
          },
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onEvent = vi.fn();

    const result = await sendRemoteTask({
      agent: {
        connection: connection({ authMode: "none", hasToken: false }),
        card: {
          name: "Unary Agent",
          skills: [],
          capabilities: { streaming: false },
          jsonRpcUrl: "https://agent.example.com/rpc",
        },
        jsonRpcEndpoint: {
          url: "https://agent.example.com/rpc",
          protocolVersion: "1.0",
        },
      },
      task: "Answer directly",
      onEvent,
    });

    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(request.method).toBe("SendMessage");
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty("Authorization");
    expect(onEvent.mock.calls.map(([event]) => event.state)).toEqual([
      "waiting",
      "completed",
    ]);
    expect(onEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      state: "completed",
      rawEvents: [expect.objectContaining({ result: expect.any(Object) })],
    }));
    expect(result).toMatchObject({
      text: "Unary answer",
      taskId: "task-unary",
      contextId: "context-unary",
      protocol: "unary",
    });
  });

  it("uses the verified UiPath v0.3 unary request and direct message result", async () => {
    const endpoint =
      "https://agent.example.com/tenant/agenthub_/a2a/agent/version";
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        jsonrpc: "2.0",
        id: "request-uipath",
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
    const onEvent = vi.fn();

    const result = await sendRemoteTask({
      agent: {
        connection: connection(),
        card: {
          name: "UiPath Agent",
          skills: [],
          capabilities: { streaming: false },
          jsonRpcUrl: endpoint,
          jsonRpcProtocolVersion: "0.3",
        },
        jsonRpcEndpoint: { url: endpoint, protocolVersion: "0.3" },
        bearerToken: "remote-secret",
      },
      task: "Run the KYC check",
      contextId: "existing-context",
      onEvent,
    });

    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;
    expect(fetchMock.mock.calls[0][0]).toBe(endpoint);
    expect(requestInit.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: "Bearer remote-secret",
    });
    expect(JSON.parse(String(requestInit.body))).toMatchObject({
      method: "message/send",
      params: {
        message: {
          kind: "message",
          contextId: "existing-context",
          role: "user",
          parts: [{ kind: "text", text: "Run the KYC check" }],
        },
        configuration: {
          acceptedOutputModes: ["text/plain"],
          blocking: true,
        },
      },
    });
    expect(result).toEqual({
      text: "A2A probe successful",
      taskId: "task-uipath",
      contextId: "context-uipath",
      terminalState: "completed",
      protocol: "unary",
    });
  });

  it("maps a rejected bearer token to UNAUTHORIZED", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));

    await expect(
      sendRemoteTask({
        agent: {
          connection: connection(),
          card: {
            name: "Agent",
            skills: [],
            capabilities: { streaming: false },
            jsonRpcUrl: "https://agent.example.com/rpc",
          },
          jsonRpcEndpoint: {
            url: "https://agent.example.com/rpc",
            protocolVersion: "1.0",
          },
          bearerToken: "bad-token",
        },
        task: "Fail",
        onEvent: vi.fn(),
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("propagates caller cancellation to fetch", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn((_url, init: RequestInit) => {
      controller.abort(new DOMException("Stopped", "AbortError"));
      return Promise.reject(init.signal?.reason);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendRemoteTask({
        agent: {
          connection: connection({ authMode: "none", hasToken: false }),
          card: {
            name: "Agent",
            skills: [],
            capabilities: { streaming: false },
            jsonRpcUrl: "https://agent.example.com/rpc",
          },
          jsonRpcEndpoint: {
            url: "https://agent.example.com/rpc",
            protocolVersion: "1.0",
          },
        },
        task: "Stop",
        signal: controller.signal,
        onEvent: vi.fn(),
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });
});
