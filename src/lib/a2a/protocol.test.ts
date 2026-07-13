import { describe, expect, it } from "vitest";
import {
  A2AClientError,
  buildSendMessageRequest,
  extractAssistantText,
  normalizeAgentCard,
  selectJsonRpcUrl,
} from "./protocol";

describe("A2A protocol helpers", () => {
  it("normalizes snake_case supported interfaces from the local agent", () => {
    const card = normalizeAgentCard({
      name: "UiPath Web Search Agent",
      description: "A2A agent backed by UiPath MCP",
      provider: { organization: "UiPath Playground" },
      version: "0.1.0",
      capabilities: { streaming: true },
      skills: [{ id: "uipath_web_search", name: "UiPath MCP Web Search" }],
      supported_interfaces: [
        {
          protocol_binding: "JSONRPC",
          protocol_version: "1.0",
          url: "https://tidy-log-6164.fly.dev/a2a/jsonrpc",
        },
      ],
    });

    expect(card.name).toBe("UiPath Web Search Agent");
    expect(card.providerName).toBe("UiPath Playground");
    expect(card.jsonRpcUrl).toBe("https://tidy-log-6164.fly.dev/a2a/jsonrpc");
    expect(card.skills[0].id).toBe("uipath_web_search");
    expect(card.capabilities?.streaming).toBe(true);
  });

  it("defaults optional Agent Card capabilities to unsupported", () => {
    const card = normalizeAgentCard({ name: "Unary Agent", skills: [] });

    expect(card.capabilities).toEqual({ streaming: false });
  });

  it("selects the discovered JSON-RPC URL", () => {
    const url = selectJsonRpcUrl({
      name: "Agent",
      skills: [],
      jsonRpcUrl: "https://agent.example.com/custom/jsonrpc",
    });

    expect(url).toBe("https://agent.example.com/custom/jsonrpc");
  });

  it("throws unsupported protocol when discovery does not advertise JSON-RPC", () => {
    expect(() =>
      selectJsonRpcUrl(
        {
          name: "Agent",
          skills: [],
          httpJsonUrl: "https://agent.example.com/rest",
        },
      ),
    ).toThrow("No JSON-RPC interface found for this agent");
  });

  it("builds the local agent SendMessage request shape", () => {
    expect(
      buildSendMessageRequest({
        text: "hi there",
        requestId: "request-1",
        messageId: "message-1",
      }),
    ).toEqual({
      jsonrpc: "2.0",
      id: "request-1",
      method: "SendMessage",
      params: {
        message: {
          messageId: "message-1",
          role: "ROLE_USER",
          parts: [{ text: "hi there" }],
        },
      },
    });
  });

  it("includes an existing A2A context on a follow-up message", () => {
    const request = buildSendMessageRequest({
      text: "follow up",
      requestId: "request-2",
      messageId: "message-2",
      contextId: "context-1",
    });

    expect(request.params.message).toEqual({
      messageId: "message-2",
      contextId: "context-1",
      role: "ROLE_USER",
      parts: [{ text: "follow up" }],
    });
  });

  it("omits contextId for the first message in a session", () => {
    const request = buildSendMessageRequest({
      text: "first message",
      requestId: "request-1",
      messageId: "message-1",
    });

    expect(request.params.message).not.toHaveProperty("contextId");
  });

  it("extracts text and task IDs from an artifact response", () => {
    const result = extractAssistantText({
      jsonrpc: "2.0",
      id: "request-1",
      result: {
        id: "task-1",
        context_id: "context-1",
        artifacts: [
          {
            name: "response",
            parts: [{ text: "Found three relevant results." }],
          },
        ],
      },
    });

    expect(result).toEqual({
      text: "Found three relevant results.",
      taskId: "task-1",
      contextId: "context-1",
    });
  });

  it("extracts text and task IDs from an SDK-wrapped task artifact", () => {
    const result = extractAssistantText({
      jsonrpc: "2.0",
      id: "request-wrapped",
      result: {
        task: {
          id: "task-wrapped",
          contextId: "context-wrapped",
          artifacts: [
            {
              name: "response",
              parts: [{ text: "Wrapped artifact text." }],
            },
          ],
        },
      },
    });

    expect(result).toEqual({
      text: "Wrapped artifact text.",
      taskId: "task-wrapped",
      contextId: "context-wrapped",
    });
  });

  it("extracts status text from an SDK-wrapped task", () => {
    const result = extractAssistantText({
      result: {
        task: {
          id: "task-failed",
          status: {
            message: {
              parts: [{ text: "Wrapped status text." }],
            },
          },
        },
      },
    });

    expect(result).toEqual({
      text: "Wrapped status text.",
      taskId: "task-failed",
    });
  });

  it("extracts text from an SDK-wrapped response message", () => {
    const result = extractAssistantText({
      result: {
        message: {
          contextId: "context-message",
          parts: [{ text: "Direct response message." }],
        },
      },
    });

    expect(result).toEqual({
      text: "Direct response message.",
      contextId: "context-message",
    });
  });

  it("selects only the last text-bearing artifact from a multi-artifact response", () => {
    const result = extractAssistantText({
      result: {
        id: "task-2",
        artifacts: [
          {
            name: "draft",
            parts: [{ text: "Draft response." }],
          },
          {
            name: "final",
            parts: [{ text: "Final response." }],
          },
          {
            name: "metadata",
            parts: [{ data: { type: "ignored" } }],
          },
        ],
      },
    });

    expect(result).toEqual({
      text: "Final response.",
      taskId: "task-2",
    });
  });

  it("falls back to the status message when no artifact text exists", () => {
    const result = extractAssistantText({
      result: {
        id: "task-3",
        status: {
          state: "completed",
          message: {
            parts: [{ text: "Status fallback text." }],
          },
        },
      },
    });

    expect(result).toEqual({
      text: "Status fallback text.",
      taskId: "task-3",
    });
  });

  it("throws a typed error when no assistant text is found", () => {
    expect(() => extractAssistantText({ result: { id: "task-1" } })).toThrow(A2AClientError);
  });

  it("returns the root JSON-RPC error message when present", () => {
    expect(() =>
      extractAssistantText({
        error: {
          code: -32001,
          message: "Agent execution failed",
        },
      }),
    ).toThrow("Agent execution failed");
  });
});
