import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ToolLoopAgent: vi.fn(),
  createAgentUIStream: vi.fn(),
  createUIMessageStream: vi.fn(),
  createUIMessageStreamResponse: vi.fn(),
  stepCountIs: vi.fn(),
  discoverRemoteAgent: vi.fn(),
  buildOrchestratorInstructions: vi.fn(),
  createRemoteAgentTools: vi.fn(),
  getOrchestratorConfig: vi.fn(),
  writer: { write: vi.fn(), merge: vi.fn() },
}));

vi.mock("ai", () => ({
  ToolLoopAgent: mocks.ToolLoopAgent,
  createAgentUIStream: mocks.createAgentUIStream,
  createUIMessageStream: mocks.createUIMessageStream,
  createUIMessageStreamResponse: mocks.createUIMessageStreamResponse,
  stepCountIs: mocks.stepCountIs,
}));

vi.mock("@/lib/server/a2a-remote", () => ({
  discoverRemoteAgent: mocks.discoverRemoteAgent,
}));

vi.mock("@/lib/agent/catalog", () => ({
  buildOrchestratorInstructions: mocks.buildOrchestratorInstructions,
}));

vi.mock("@/lib/agent/tools", () => ({
  createRemoteAgentTools: mocks.createRemoteAgentTools,
}));

vi.mock("@/lib/server/env", () => ({
  getOrchestratorConfig: mocks.getOrchestratorConfig,
}));

function connection(overrides: Record<string, unknown> = {}) {
  return {
    id: "conn-1",
    name: "Research Agent",
    baseUrl: "https://agent.example.com",
    authMode: "none",
    hasToken: false,
    createdAt: "2026-07-13T00:00:00.000Z",
    updatedAt: "2026-07-13T00:00:00.000Z",
    ...overrides,
  };
}

function body(overrides: Record<string, unknown> = {}) {
  return {
    sessionId: "agent-session-1",
    messages: [
      { id: "user-1", role: "user", parts: [{ type: "text", text: "Research A2A" }] },
    ],
    connections: [connection()],
    remoteContexts: { "conn-1": "context-1" },
    ...overrides,
  };
}

describe("POST /api/agent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    mocks.getOrchestratorConfig.mockReturnValue({
      model: "openai/gpt-5-mini",
      remoteTimeoutMs: 120_000,
      turnTimeoutMs: 240_000,
      maxSteps: 6,
      maxDelegations: 3,
    });
    mocks.stepCountIs.mockReturnValue("six-step-limit");
    mocks.buildOrchestratorInstructions.mockReturnValue("orchestrator instructions");
    mocks.createRemoteAgentTools.mockReturnValue({ delegate_research: {} });
    mocks.ToolLoopAgent.mockImplementation(function ToolLoopAgent(settings) {
      return { settings };
    });
    mocks.createAgentUIStream.mockResolvedValue(new ReadableStream());
    mocks.createUIMessageStream.mockImplementation((options) => ({ options }));
    mocks.createUIMessageStreamResponse.mockImplementation(async ({ stream }) => {
      await stream.options.execute({ writer: mocks.writer });
      return Response.json({ streamed: true });
    });
    mocks.discoverRemoteAgent.mockResolvedValue({
      connection: connection(),
      card: {
        name: "Fresh Research Agent",
        skills: [],
        capabilities: { streaming: true },
        jsonRpcUrl: "https://agent.example.com/rpc",
      },
      jsonRpcEndpoint: {
        url: "https://agent.example.com/rpc",
        protocolVersion: "1.0",
      },
    });
  });

  it("exports the 240 second route duration", async () => {
    const route = await import("./route");

    expect(route.maxDuration).toBe(240);
  });

  it("rejects invalid JSON", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent", { method: "POST", body: "{" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: { code: "INVALID_REQUEST", message: "Request body must be valid JSON" },
    });
  });

  it("rejects an empty message list", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        body: JSON.stringify(body({ messages: [] })),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "INVALID_REQUEST" },
    });
  });

  it("rejects invalid connection URLs before creating a stream", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        body: JSON.stringify(body({ connections: [connection({ baseUrl: "not-a-url" })] })),
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.createUIMessageStream).not.toHaveBeenCalled();
  });

  it("refreshes cards and streams a bounded dynamic ToolLoopAgent", async () => {
    const { POST } = await import("./route");
    const request = new Request("http://localhost/api/agent", {
      method: "POST",
      body: JSON.stringify(body()),
    });
    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(mocks.discoverRemoteAgent).toHaveBeenCalledWith(
      expect.objectContaining({ id: "conn-1", baseUrl: "https://agent.example.com" }),
      expect.any(AbortSignal),
    );
    expect(mocks.createRemoteAgentTools).toHaveBeenCalledWith(
      expect.objectContaining({
        contexts: { "conn-1": "context-1" },
        writer: mocks.writer,
        maxDelegations: 3,
        signal: expect.any(AbortSignal),
      }),
    );
    expect(mocks.stepCountIs).toHaveBeenCalledWith(6);
    expect(mocks.ToolLoopAgent).toHaveBeenCalledWith({
      model: "openai/gpt-5-mini",
      instructions: "orchestrator instructions",
      tools: { delegate_research: {} },
      stopWhen: "six-step-limit",
    });
    expect(mocks.createAgentUIStream).toHaveBeenCalledWith(
      expect.objectContaining({
        uiMessages: body().messages,
        abortSignal: expect.any(AbortSignal),
        timeout: { totalMs: 240_000 },
      }),
    );
    expect(mocks.writer.merge).toHaveBeenCalledWith(expect.any(ReadableStream));
  });

  it("writes a discovery warning and still creates a tool-less agent", async () => {
    mocks.discoverRemoteAgent.mockRejectedValue(
      Object.assign(new Error("Card unavailable"), { code: "DISCOVERY_FAILED" }),
    );
    mocks.createRemoteAgentTools.mockReturnValue({});

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/agent", {
        method: "POST",
        body: JSON.stringify(body()),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.writer.write).toHaveBeenCalledWith({
      type: "data-delegation",
      id: "discovery-conn-1",
      data: expect.objectContaining({
        connectionId: "conn-1",
        agentName: "Research Agent",
        state: "discovery_failed",
        errorCode: "DISCOVERY_FAILED",
      }),
    });
    expect(mocks.createRemoteAgentTools).toHaveBeenCalledWith(
      expect.objectContaining({ agents: [] }),
    );
    expect(mocks.buildOrchestratorInstructions).toHaveBeenCalledWith([]);
  });
});
