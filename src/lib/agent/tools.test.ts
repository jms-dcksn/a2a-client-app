import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UIMessageStreamWriter } from "ai";
import type { DiscoveredRemoteAgent, AgentUIMessage } from "./types";

const mocks = vi.hoisted(() => ({
  sendRemoteTask: vi.fn(),
}));

vi.mock("@/lib/server/a2a-remote", () => ({
  sendRemoteTask: mocks.sendRemoteTask,
}));

import { createRemoteAgentTools } from "./tools";

function agent(id: string, name: string): DiscoveredRemoteAgent {
  return {
    connection: {
      id,
      name,
      baseUrl: `https://${id}.example.com`,
      authMode: "none",
      hasToken: false,
      createdAt: "2026-07-13T00:00:00.000Z",
      updatedAt: "2026-07-13T00:00:00.000Z",
    },
    card: {
      name,
      skills: [{ id: "research", name: "Research" }],
      capabilities: { streaming: true },
      jsonRpcUrl: `https://${id}.example.com/rpc`,
    },
    jsonRpcEndpoint: {
      url: `https://${id}.example.com/rpc`,
      protocolVersion: "1.0",
    },
  };
}

function executionOptions(toolCallId: string) {
  return {
    toolCallId,
    messages: [],
    context: undefined,
  };
}

describe("createRemoteAgentTools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sendRemoteTask.mockResolvedValue({
      text: "Remote result",
      taskId: "task-1",
      contextId: "new-context",
      terminalState: "completed",
      protocol: "streaming",
    });
  });

  it("creates one described tool per discovered agent", () => {
    const tools = createRemoteAgentTools({
      agents: [agent("one", "Research Agent"), agent("two", "Policy Agent")],
      contexts: {},
      writer: { write: vi.fn() } as unknown as UIMessageStreamWriter<AgentUIMessage>,
      maxDelegations: 3,
    });

    expect(Object.keys(tools)).toHaveLength(2);
    expect(Object.values(tools).map((tool) => tool.description)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Research Agent"),
        expect.stringContaining("Policy Agent"),
      ]),
    );
  });

  it("delegates with the latest remote context and reconciles progress", async () => {
    const write = vi.fn();
    mocks.sendRemoteTask.mockImplementation(async ({ onEvent }) => {
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "working",
        detail: "Searching",
        responseText: "Hello",
        responseSource: "status",
        protocol: "streaming",
        rawEvents: [{ sequence: 1 }],
      });
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "working",
        responseText: "Hello ",
        responseSource: "status",
        protocol: "streaming",
        rawEvents: [{ sequence: 1 }, { sequence: 2 }],
      });
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "completed",
        responseText: "Hello world",
        responseSource: "status",
        protocol: "streaming",
        rawEvents: [{ sequence: 1 }, { sequence: 2 }, { sequence: 3 }],
      });
      return {
        text: "Remote result",
        taskId: "task-1",
        contextId: "new-context",
        terminalState: "completed",
        protocol: "streaming",
      };
    });
    const tools = createRemoteAgentTools({
      agents: [agent("one", "Research Agent")],
      contexts: { one: "existing-context" },
      writer: { write } as unknown as UIMessageStreamWriter<AgentUIMessage>,
      maxDelegations: 3,
    });
    const remoteTool = Object.values(tools)[0];

    const output = await remoteTool.execute?.(
      { task: "Find current sources", skillId: "research" },
      executionOptions("call-1"),
    );

    expect(mocks.sendRemoteTask).toHaveBeenCalledWith(
      expect.objectContaining({
        task: "Find current sources",
        contextId: "existing-context",
      }),
    );
    expect(write).toHaveBeenNthCalledWith(1, {
      type: "data-delegation",
      id: "call-1",
      data: expect.objectContaining({
        delegationId: "call-1",
        connectionId: "one",
        state: "delegated",
        skillId: "research",
      }),
    });
    const delegationWrites = write.mock.calls
      .map(([part]) => part)
      .filter((part) => part.type === "data-delegation");
    expect(delegationWrites.map((part) => part.data.state)).toEqual([
      "delegated",
      "working",
      "completed",
    ]);
    expect(delegationWrites[1]).toEqual({
      type: "data-delegation",
      id: "call-1",
      data: expect.objectContaining({
        delegationId: "call-1",
        state: "working",
      }),
    });
    expect(delegationWrites.at(-1)).toEqual({
      type: "data-delegation",
      id: "call-1",
      data: expect.objectContaining({
        state: "completed",
        progressStates: ["delegated", "working", "completed"],
        rawEvents: [{ sequence: 1 }, { sequence: 2 }, { sequence: 3 }],
      }),
    });
    expect(write.mock.calls
      .map(([part]) => part)
      .filter((part) => part.type === "data-remote-response"))
      .toEqual([
        {
          type: "data-remote-response",
          id: "response-call-1",
          data: {
            delegationId: "call-1",
            connectionId: "one",
            agentName: "Research Agent",
            text: "Hello",
            state: "streaming",
          },
        },
        {
          type: "data-remote-response",
          id: "response-call-1",
          data: {
            delegationId: "call-1",
            connectionId: "one",
            agentName: "Research Agent",
            text: "Hello ",
            state: "streaming",
          },
        },
        {
          type: "data-remote-response",
          id: "response-call-1",
          data: {
            delegationId: "call-1",
            connectionId: "one",
            agentName: "Research Agent",
            text: "Hello world",
            state: "complete",
          },
        },
      ]);
    expect(output).toEqual({
      ok: true,
      agentName: "Research Agent",
      connectionId: "one",
      text: "Remote result",
      taskId: "task-1",
      contextId: "new-context",
      terminalState: "completed",
      protocol: "streaming",
    });
  });

  it("carries the requested task on every delegation event", async () => {
    const write = vi.fn();
    mocks.sendRemoteTask.mockImplementation(async ({ onEvent }) => {
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "completed",
        protocol: "streaming",
      });
      return {
        text: "Remote result",
        taskId: "task-1",
        contextId: "new-context",
        terminalState: "completed",
        protocol: "streaming",
      };
    });
    const tools = createRemoteAgentTools({
      agents: [agent("one", "Research Agent")],
      contexts: {},
      writer: { write } as unknown as UIMessageStreamWriter<AgentUIMessage>,
      maxDelegations: 3,
    });

    await Object.values(tools)[0].execute?.(
      { task: "Find current sources" },
      executionOptions("call-1"),
    );

    const delegations = write.mock.calls
      .map(([event]) => event)
      .filter((event) => event.type === "data-delegation");
    expect(delegations.length).toBeGreaterThan(1);
    for (const event of delegations) {
      expect(event.data.task).toBe("Find current sources");
    }
  });

  it("allows sequential calls and rejects a fourth delegation", async () => {
    mocks.sendRemoteTask.mockImplementation(async ({ task, onEvent }) => {
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "completed",
        responseText: task,
        responseSource: "message",
        protocol: "streaming",
      });
      return {
        text: task,
        terminalState: "completed",
        protocol: "streaming",
      };
    });
    const write = vi.fn();
    const tools = createRemoteAgentTools({
      agents: [agent("one", "Research Agent")],
      contexts: {},
      writer: { write } as unknown as UIMessageStreamWriter<AgentUIMessage>,
      maxDelegations: 3,
    });
    const remoteTool = Object.values(tools)[0];

    await remoteTool.execute?.({ task: "One" }, executionOptions("call-1"));
    await remoteTool.execute?.({ task: "Two" }, executionOptions("call-2"));
    await remoteTool.execute?.({ task: "Three" }, executionOptions("call-3"));
    const fourth = await remoteTool.execute?.(
      { task: "Four" },
      executionOptions("call-4"),
    );

    expect(mocks.sendRemoteTask).toHaveBeenCalledTimes(3);
    expect(write.mock.calls
      .map(([part]) => part)
      .filter((part) => part.type === "data-remote-response")
      .map((part) => part.id))
      .toEqual(["response-call-1", "response-call-2", "response-call-3"]);
    expect(fourth).toEqual({
      ok: false,
      code: "DELEGATION_LIMIT",
      message: "This turn is limited to 3 remote delegations",
    });
  });

  it("returns sanitized structured failures and writes a failed state", async () => {
    const write = vi.fn();
    mocks.sendRemoteTask.mockImplementation(async ({ onEvent }) => {
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "working",
        responseText: "Partial answer",
        responseSource: "status",
        protocol: "streaming",
        rawEvents: [{ sequence: 1 }],
      });
      throw Object.assign(new Error("The bearer token was rejected"), {
        code: "UNAUTHORIZED",
      });
    });
    const failedAgent = agent("one", "Research Agent");
    failedAgent.card.capabilities = { streaming: false };
    const tools = createRemoteAgentTools({
      agents: [failedAgent],
      contexts: {},
      writer: { write } as unknown as UIMessageStreamWriter<AgentUIMessage>,
      maxDelegations: 3,
    });

    const output = await Object.values(tools)[0].execute?.(
      { task: "Fail safely" },
      executionOptions("call-failed"),
    );

    expect(output).toEqual({
      ok: false,
      code: "UNAUTHORIZED",
      message: "The bearer token was rejected",
      agentName: "Research Agent",
      connectionId: "one",
    });
    expect(write).toHaveBeenLastCalledWith({
      type: "data-delegation",
      id: "call-failed",
      data: expect.objectContaining({
        state: "failed",
        errorCode: "UNAUTHORIZED",
        protocol: "unary",
        progressStates: ["delegated", "working", "failed"],
        rawEvents: [{ sequence: 1 }],
      }),
    });
    expect(write.mock.calls
      .map(([part]) => part)
      .filter((part) => part.type === "data-remote-response"))
      .toEqual([
        expect.objectContaining({
          id: "response-call-failed",
          data: expect.objectContaining({
            text: "Partial answer",
            state: "streaming",
          }),
        }),
        expect.objectContaining({
          id: "response-call-failed",
          data: expect.objectContaining({
            text: "Partial answer",
            state: "failed",
          }),
        }),
      ]);
  });
  it("does not resend the accumulated response for a text-free heartbeat", async () => {
    const write = vi.fn();
    mocks.sendRemoteTask.mockImplementation(async ({ onEvent }) => {
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "working",
        responseText: "Partial",
        responseSource: "status",
        protocol: "streaming",
        rawEvents: [{ sequence: 1 }],
      });
      // A status heartbeat carrying no new text must not resend the string.
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "working",
        responseSource: "status",
        protocol: "streaming",
        rawEvents: [{ sequence: 1 }, { sequence: 2 }],
      });
      await onEvent({
        connectionId: "one",
        agentName: "Research Agent",
        state: "completed",
        responseText: "Partial",
        responseSource: "status",
        protocol: "streaming",
        rawEvents: [{ sequence: 1 }, { sequence: 2 }, { sequence: 3 }],
      });
      return {
        text: "Partial",
        terminalState: "completed",
        protocol: "streaming",
      };
    });
    const tools = createRemoteAgentTools({
      agents: [agent("one", "Research Agent")],
      contexts: {},
      writer: { write } as unknown as UIMessageStreamWriter<AgentUIMessage>,
      maxDelegations: 3,
    });
    const remoteTool = Object.values(tools)[0];

    await remoteTool.execute?.({ task: "Check" }, executionOptions("call-1"));

    const responseWrites = write.mock.calls
      .map(([part]) => part)
      .filter((part) => part.type === "data-remote-response");

    // Two writes, not three: the heartbeat changed neither text nor state.
    expect(responseWrites.map((part) => part.data.state)).toEqual([
      "streaming",
      "complete",
    ]);
    expect(responseWrites.every((part) => part.data.text === "Partial")).toBe(true);
  });
});
