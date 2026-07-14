import type {
  A2AJsonRpcEndpoint,
  A2AProtocolVersion,
  AgentCardSummary,
  AgentSkillSummary,
} from "@/lib/types";

export class A2AClientError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "DISCOVERY_FAILED"
      | "MISSING_TOKEN"
      | "UNAUTHORIZED"
      | "UNSUPPORTED_PROTOCOL"
      | "TIMEOUT"
      | "NETWORK"
      | "INVALID_RESPONSE",
    public readonly status?: number,
  ) {
    super(message);
    this.name = "A2AClientError";
  }
}

export interface A2AV1JsonRpcRequest {
  jsonrpc: "2.0";
  id: string;
  method: "SendMessage" | "SendStreamingMessage";
  params: {
    message: {
      messageId: string;
      contextId?: string;
      role: "ROLE_USER";
      parts: Array<{ text: string }>;
    };
  };
}

export interface A2AV03JsonRpcRequest {
  jsonrpc: "2.0";
  id: string;
  method: "message/send" | "message/stream";
  params: {
    message: {
      kind: "message";
      messageId: string;
      contextId?: string;
      role: "user";
      parts: Array<{ kind: "text"; text: string }>;
    };
    configuration: {
      acceptedOutputModes: ["text/plain"];
      blocking?: true;
    };
  };
}

export type A2AJsonRpcRequest = A2AV1JsonRpcRequest | A2AV03JsonRpcRequest;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return undefined;
}

function readArray(record: Record<string, unknown>, keys: string[]): unknown[] {
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value;
    }
  }
  return [];
}

function normalizeSkill(value: unknown): AgentSkillSummary | undefined {
  const record = asRecord(value);
  const id = readString(record, ["id"]);
  const name = readString(record, ["name"]);
  if (!id || !name) {
    return undefined;
  }

  return {
    id,
    name,
    description: readString(record, ["description"]),
  };
}

function normalizeProtocolVersion(value?: string): A2AProtocolVersion | undefined {
  if (value?.startsWith("0.3")) {
    return "0.3";
  }
  if (value?.startsWith("1.")) {
    return "1.0";
  }
  return undefined;
}

export function normalizeAgentCard(card: unknown): AgentCardSummary {
  const record = asRecord(card);
  const capabilities = asRecord(record.capabilities);
  const provider = asRecord(record.provider);
  const interfaces = readArray(record, ["supportedInterfaces", "supported_interfaces"]);
  const legacyInterfaces = readArray(record, ["additionalInterfaces", "additional_interfaces"]);
  const legacyProtocolVersion = normalizeProtocolVersion(
    readString(record, ["protocolVersion", "protocol_version"]),
  );
  const skills = readArray(record, ["skills"]).map(normalizeSkill).filter((skill): skill is AgentSkillSummary => Boolean(skill));

  let jsonRpcUrl: string | undefined;
  let jsonRpcProtocolVersion: A2AProtocolVersion | undefined;
  let httpJsonUrl: string | undefined;

  for (const item of interfaces) {
    const interfaceRecord = asRecord(item);
    const binding = readString(interfaceRecord, ["protocolBinding", "protocol_binding"])?.toLowerCase();
    const url = readString(interfaceRecord, ["url"]);
    if (!binding || !url) {
      continue;
    }

    if (!jsonRpcUrl && binding.includes("jsonrpc")) {
      jsonRpcUrl = url;
      jsonRpcProtocolVersion =
        normalizeProtocolVersion(
          readString(interfaceRecord, ["protocolVersion", "protocol_version"]),
        ) || "1.0";
    }
    if (!httpJsonUrl && (binding.includes("http+json") || binding === "http")) {
      httpJsonUrl = url;
    }
  }

  for (const item of legacyInterfaces) {
    const interfaceRecord = asRecord(item);
    const binding = readString(interfaceRecord, ["transport", "protocolBinding"])?.toLowerCase();
    const url = readString(interfaceRecord, ["url"]);
    if (!binding || !url) {
      continue;
    }
    if (!jsonRpcUrl && binding.includes("jsonrpc")) {
      jsonRpcUrl = url;
      jsonRpcProtocolVersion = legacyProtocolVersion || "0.3";
    }
    if (!httpJsonUrl && (binding.includes("http+json") || binding === "http")) {
      httpJsonUrl = url;
    }
  }

  const legacyUrl = readString(record, ["url"]);
  const preferredTransport = readString(record, [
    "preferredTransport",
    "preferred_transport",
  ])?.toLowerCase();
  if (legacyProtocolVersion === "0.3" && legacyUrl) {
    if (
      !jsonRpcUrl &&
      (preferredTransport?.includes("jsonrpc") ||
        (!preferredTransport && legacyInterfaces.length === 0))
    ) {
      jsonRpcUrl = legacyUrl;
      jsonRpcProtocolVersion = "0.3";
    }
    if (
      !httpJsonUrl &&
      (preferredTransport?.includes("http+json") || preferredTransport === "http")
    ) {
      httpJsonUrl = legacyUrl;
    }
  }

  return {
    name: readString(record, ["name"]) || "Unknown A2A Agent",
    description: readString(record, ["description"]),
    providerName: readString(provider, ["organization", "name"]),
    version: readString(record, ["version"]),
    skills,
    capabilities: {
      streaming: capabilities.streaming === true,
    },
    jsonRpcUrl,
    jsonRpcProtocolVersion,
    httpJsonUrl,
  };
}

export function selectJsonRpcEndpoint(card: AgentCardSummary): A2AJsonRpcEndpoint {
  if (card.jsonRpcUrl) {
    return {
      url: card.jsonRpcUrl,
      protocolVersion: card.jsonRpcProtocolVersion || "1.0",
    };
  }
  throw new A2AClientError(
    "No JSON-RPC interface found for this agent",
    "UNSUPPORTED_PROTOCOL",
    502,
  );
}

export function selectJsonRpcUrl(card: AgentCardSummary): string {
  return selectJsonRpcEndpoint(card).url;
}

export function buildSendMessageRequest(input: {
  text: string;
  requestId?: string;
  messageId?: string;
  contextId?: string;
  protocolVersion?: A2AProtocolVersion;
}): A2AJsonRpcRequest {
  return buildMessageRequest("unary", input);
}

export function buildSendStreamingMessageRequest(input: {
  text: string;
  requestId?: string;
  messageId?: string;
  contextId?: string;
  protocolVersion?: A2AProtocolVersion;
}): A2AJsonRpcRequest {
  return buildMessageRequest("streaming", input);
}

function buildMessageRequest(
  mode: "unary" | "streaming",
  input: {
    text: string;
    requestId?: string;
    messageId?: string;
    contextId?: string;
    protocolVersion?: A2AProtocolVersion;
  },
): A2AJsonRpcRequest {
  const requestId = input.requestId || crypto.randomUUID();
  const messageId = input.messageId || crypto.randomUUID();
  if (input.protocolVersion === "0.3") {
    return {
      jsonrpc: "2.0",
      id: requestId,
      method: mode === "streaming" ? "message/stream" : "message/send",
      params: {
        message: {
          kind: "message",
          messageId,
          ...(input.contextId ? { contextId: input.contextId } : {}),
          role: "user",
          parts: [{ kind: "text", text: input.text }],
        },
        configuration: {
          acceptedOutputModes: ["text/plain"],
          ...(mode === "unary" ? { blocking: true as const } : {}),
        },
      },
    };
  }

  return {
    jsonrpc: "2.0",
    id: requestId,
    method: mode === "streaming" ? "SendStreamingMessage" : "SendMessage",
    params: {
      message: {
        messageId,
        ...(input.contextId ? { contextId: input.contextId } : {}),
        role: "ROLE_USER",
        parts: [{ text: input.text }],
      },
    },
  };
}

function collectTextParts(value: unknown): string[] {
  const record = asRecord(value);
  const parts = readArray(record, ["parts"]);
  return parts
    .map((part) => readString(asRecord(part), ["text"]))
    .filter((text): text is string => Boolean(text));
}

function buildAssistantTextResult(text: string, taskId?: string, contextId?: string): {
  text: string;
  taskId?: string;
  contextId?: string;
} {
  const result: {
    text: string;
    taskId?: string;
    contextId?: string;
  } = { text };
  if (taskId) {
    result.taskId = taskId;
  }
  if (contextId) {
    result.contextId = contextId;
  }
  return result;
}

export function extractAssistantText(response: unknown): {
  text: string;
  taskId?: string;
  contextId?: string;
} {
  const root = asRecord(response);
  const rootError = asRecord(root.error);
  const errorMessage = readString(rootError, ["message"]);
  if (errorMessage) {
    throw new A2AClientError(errorMessage, "INVALID_RESPONSE", 502);
  }

  const result = asRecord(root.result ?? response);
  const task = asRecord(result.task);
  const message = asRecord(result.message);
  const payload = Object.keys(task).length > 0 ? task : Object.keys(message).length > 0 ? message : result;
  const taskId = readString(payload, ["id", "taskId", "task_id"]);
  const contextId = readString(payload, ["contextId", "context_id"]);

  const artifacts = readArray(payload, ["artifacts"]);
  for (let index = artifacts.length - 1; index >= 0; index -= 1) {
    const artifactText = collectTextParts(artifacts[index]).join("\n").trim();
    if (artifactText) {
      return buildAssistantTextResult(artifactText, taskId, contextId);
    }
  }

  const status = asRecord(payload.status);
  const statusText = collectTextParts(asRecord(status.message)).join("\n").trim();
  if (statusText) {
    return buildAssistantTextResult(statusText, taskId, contextId);
  }

  const historyText = readArray(payload, ["history"])
    .flatMap((message) => collectTextParts(message))
    .filter(Boolean)
    .at(-1);
  if (historyText) {
    return buildAssistantTextResult(historyText, taskId, contextId);
  }

  const messageText = collectTextParts(payload).join("\n").trim();
  if (messageText) {
    return buildAssistantTextResult(messageText, taskId, contextId);
  }

  throw new A2AClientError("A2A response did not include assistant text", "INVALID_RESPONSE");
}
