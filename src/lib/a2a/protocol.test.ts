import { describe, expect, it } from "vitest";
import {
  A2AClientError,
  buildSendMessageRequest,
  buildSendStreamingMessageRequest,
  extractAssistantText,
  normalizeAgentCard,
  selectJsonRpcEndpoint,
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

  it("normalizes the verified UiPath v0.3 card as a JSON-RPC endpoint", () => {
    const card = normalizeAgentCard({
      name: "KYC_DocumentationValidationConversational",
      url: "https://staging.uipath.com/org/tenant/agenthub_/a2a/agent/version",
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
    });

    expect(selectJsonRpcEndpoint(card)).toEqual({
      url: "https://staging.uipath.com/org/tenant/agenthub_/a2a/agent/version",
      protocolVersion: "0.3",
    });
    expect(card.capabilities?.streaming).toBe(true);
  });

  it("preserves a v1.0 JSON-RPC interface version", () => {
    const card = normalizeAgentCard({
      name: "A2A v1 Agent",
      supportedInterfaces: [
        {
          protocolBinding: "JSONRPC",
          protocolVersion: "1.0",
          url: "https://agent.example.com/rpc",
        },
      ],
      skills: [],
    });

    expect(selectJsonRpcEndpoint(card)).toEqual({
      url: "https://agent.example.com/rpc",
      protocolVersion: "1.0",
    });
  });

  it("does not reinterpret an explicit legacy HTTP+JSON card as JSON-RPC", () => {
    const card = normalizeAgentCard({
      name: "Legacy REST Agent",
      url: "https://agent.example.com/rest",
      protocolVersion: "0.3.0",
      preferredTransport: "HTTP+JSON",
      additionalInterfaces: [],
      skills: [],
    });

    expect(() => selectJsonRpcEndpoint(card)).toThrow(
      "No JSON-RPC interface found for this agent",
    );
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

  it("builds the verified UiPath v0.3 unary request shape", () => {
    expect(
      buildSendMessageRequest({
        text: "hello",
        requestId: "request-1",
        messageId: "message-1",
        protocolVersion: "0.3",
      }),
    ).toEqual({
      jsonrpc: "2.0",
      id: "request-1",
      method: "message/send",
      params: {
        message: {
          kind: "message",
          messageId: "message-1",
          role: "user",
          parts: [{ kind: "text", text: "hello" }],
        },
        configuration: {
          acceptedOutputModes: ["text/plain"],
          blocking: true,
        },
      },
    });
  });

  it("builds a UiPath v0.3 streaming request without blocking", () => {
    expect(
      buildSendStreamingMessageRequest({
        text: "stream this",
        requestId: "request-stream",
        messageId: "message-stream",
        contextId: "context-1",
        protocolVersion: "0.3",
      }),
    ).toEqual({
      jsonrpc: "2.0",
      id: "request-stream",
      method: "message/stream",
      params: {
        message: {
          kind: "message",
          messageId: "message-stream",
          contextId: "context-1",
          role: "user",
          parts: [{ kind: "text", text: "stream this" }],
        },
        configuration: {
          acceptedOutputModes: ["text/plain"],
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
