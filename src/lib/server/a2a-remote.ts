import "server-only";

import {
  A2AClientError,
  buildSendMessageRequest,
  buildSendStreamingMessageRequest,
  extractAssistantText,
  normalizeAgentCard,
  selectJsonRpcEndpoint,
} from "@/lib/a2a/protocol";
import { parseSseStream } from "@/lib/a2a/streaming";
import { appendRawA2AEvent } from "@/lib/a2a/raw-events";
import { appendRemoteResponseText } from "@/lib/a2a/response-text";
import type {
  DelegationEvent,
  DelegationState,
  DiscoveredRemoteAgent,
  RemoteAgentResult,
} from "@/lib/agent/types";
import type { ConnectionMetadata } from "@/lib/types";
import { resolveConnectionBearerToken } from "./connection-auth";
import { getOrchestratorConfig } from "./env";
import {
  isTimeoutError,
  normalizeBaseUrl,
  resolveAllowedJsonRpcUrl,
} from "./http";

type EventHandler = (event: Omit<DelegationEvent, "delegationId">) => void | Promise<void>;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readString(record: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return undefined;
}

function readArray(record: Record<string, unknown>, ...keys: string[]): unknown[] {
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value;
    }
  }
  return [];
}

function collectText(value: unknown): string {
  const record = asRecord(value);
  return readArray(record, "parts")
    .map((part) => readString(asRecord(part), "text"))
    .filter((text): text is string => Boolean(text))
    .join("\n")
    .trim();
}

function mapTaskState(value?: string): DelegationState {
  const normalized = value?.toLowerCase() || "";
  if (normalized.includes("submitted")) return "submitted";
  if (normalized.includes("completed")) return "completed";
  if (normalized.includes("failed")) return "failed";
  if (normalized.includes("cancel")) return "canceled";
  if (normalized.includes("reject")) return "rejected";
  return "working";
}

function isTerminalState(
  state: DelegationState,
): state is "completed" | "failed" | "canceled" | "rejected" {
  return ["completed", "failed", "canceled", "rejected"].includes(state);
}

function combineSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export async function discoverRemoteAgent(
  connection: ConnectionMetadata,
  signal?: AbortSignal,
): Promise<DiscoveredRemoteAgent> {
  const baseUrl = normalizeBaseUrl(connection.baseUrl);
  const bearerToken = await resolveConnectionBearerToken(connection, baseUrl);
  if (
    (connection.authMode === "bearer" ||
      connection.sendBearerTokenOnDiscovery) &&
    !bearerToken
  ) {
    throw new A2AClientError(
      "This agent requires a bearer token",
      "MISSING_TOKEN",
      401,
    );
  }
  const requestSignal = combineSignal(
    signal,
    getOrchestratorConfig().remoteTimeoutMs,
  );

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/.well-known/agent-card.json`, {
      method: "GET",
      ...(connection.sendBearerTokenOnDiscovery && bearerToken
        ? { headers: { Authorization: `Bearer ${bearerToken}` } }
        : {}),
      signal: requestSignal,
    });
  } catch (error) {
    if (signal?.aborted) {
      throw signal.reason;
    }
    if (isTimeoutError(error) || requestSignal.aborted) {
      throw new A2AClientError("Agent Card discovery timed out", "TIMEOUT", 504);
    }
    throw new A2AClientError("Agent Card discovery failed", "DISCOVERY_FAILED", 502);
  }

  if (!response.ok) {
    throw new A2AClientError(
      `Agent Card discovery failed with HTTP ${response.status}`,
      "DISCOVERY_FAILED",
      502,
    );
  }

  let rawCard: unknown;
  try {
    rawCard = await response.json();
  } catch {
    throw new A2AClientError("Agent Card returned invalid JSON", "DISCOVERY_FAILED", 502);
  }

  const card = normalizeAgentCard(rawCard);
  const selectedEndpoint = selectJsonRpcEndpoint(card);
  const jsonRpcEndpoint = {
    ...selectedEndpoint,
    url: resolveAllowedJsonRpcUrl(selectedEndpoint.url, baseUrl),
  };
  return {
    connection: { ...connection, baseUrl },
    card,
    jsonRpcEndpoint,
    bearerToken,
  };
}

function baseEvent(
  agent: DiscoveredRemoteAgent,
  protocol: "streaming" | "unary",
): Pick<DelegationEvent, "connectionId" | "agentName" | "protocol"> {
  return {
    connectionId: agent.connection.id,
    agentName: agent.card.name,
    protocol,
  };
}

function parseStreamingEvent(payload: unknown): {
  state: DelegationState;
  detail?: string;
  responseText?: string;
  responseAppend?: boolean;
  responseSource?: "status" | "artifact" | "message";
  taskId?: string;
  contextId?: string;
} {
  const root = asRecord(payload);
  const error = asRecord(root.error);
  const errorMessage = readString(error, "message");
  if (errorMessage) {
    throw new A2AClientError(errorMessage, "INVALID_RESPONSE", 502);
  }

  const result = asRecord(root.result ?? payload);
  const kind = readString(result, "kind")?.toLowerCase();
  const task = kind === "task" ? result : asRecord(result.task);
  if (Object.keys(task).length > 0) {
    const status = asRecord(task.status);
    let text = "";
    for (const artifact of readArray(task, "artifacts")) {
      text = collectText(artifact) || text;
    }
    return {
      state: mapTaskState(readString(status, "state")),
      detail: collectText(status.message),
      responseText: text || undefined,
      responseSource: text ? "artifact" : undefined,
      taskId: readString(task, "id", "taskId", "task_id"),
      contextId: readString(task, "contextId", "context_id"),
    };
  }

  const statusUpdate =
    kind === "status-update" || kind === "status_update" || kind === "statusupdate"
      ? result
      : asRecord(result.statusUpdate ?? result.status_update);
  if (Object.keys(statusUpdate).length > 0) {
    const status = asRecord(statusUpdate.status);
    return {
      state: mapTaskState(readString(status, "state")),
      responseText: collectText(status.message) || undefined,
      responseSource: collectText(status.message) ? "status" : undefined,
      taskId: readString(statusUpdate, "taskId", "task_id"),
      contextId: readString(statusUpdate, "contextId", "context_id"),
    };
  }

  const artifactUpdate =
    kind === "artifact-update" || kind === "artifact_update" || kind === "artifactupdate"
      ? result
      : asRecord(result.artifactUpdate ?? result.artifact_update);
  if (Object.keys(artifactUpdate).length > 0) {
    const text = collectText(artifactUpdate.artifact);
    return {
      state: "artifact",
      responseText: text || undefined,
      responseAppend:
        typeof artifactUpdate.append === "boolean"
          ? artifactUpdate.append
          : undefined,
      responseSource: text ? "artifact" : undefined,
      taskId: readString(artifactUpdate, "taskId", "task_id"),
      contextId: readString(artifactUpdate, "contextId", "context_id"),
    };
  }

  const message = kind === "message" ? result : asRecord(result.message);
  if (Object.keys(message).length > 0) {
    return {
      state: "completed",
      responseText: collectText(message) || undefined,
      responseSource: collectText(message) ? "message" : undefined,
      taskId: readString(message, "taskId", "task_id"),
      contextId: readString(message, "contextId", "context_id"),
    };
  }

  throw new A2AClientError("A2A stream returned an unknown event", "INVALID_RESPONSE", 502);
}

export async function sendRemoteTask(input: {
  agent: DiscoveredRemoteAgent;
  task: string;
  contextId?: string;
  signal?: AbortSignal;
  onEvent: EventHandler;
}): Promise<RemoteAgentResult> {
  const { agent } = input;
  const streaming = agent.card.capabilities?.streaming === true;
  const protocol = streaming ? "streaming" : "unary";
  const signal = combineSignal(
    input.signal,
    getOrchestratorConfig().remoteTimeoutMs,
  );
  const request = streaming
    ? buildSendStreamingMessageRequest({
        text: input.task,
        contextId: input.contextId,
        protocolVersion: agent.jsonRpcEndpoint.protocolVersion,
      })
    : buildSendMessageRequest({
        text: input.task,
        contextId: input.contextId,
        protocolVersion: agent.jsonRpcEndpoint.protocolVersion,
      });

  if (!streaming) {
    await input.onEvent({ ...baseEvent(agent, protocol), state: "waiting" });
  }

  let response: Response;
  try {
    response = await fetch(agent.jsonRpcEndpoint.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(agent.jsonRpcEndpoint.protocolVersion === "1.0"
          ? { "A2A-Version": "1.0" }
          : {}),
        ...(streaming ? { Accept: "text/event-stream" } : {}),
        ...(agent.bearerToken
          ? { Authorization: `Bearer ${agent.bearerToken}` }
          : {}),
      },
      body: JSON.stringify(request),
      signal,
    });
  } catch (error) {
    if (input.signal?.aborted) {
      throw input.signal.reason;
    }
    if (isTimeoutError(error) || signal.aborted) {
      throw new A2AClientError("Agent request timed out", "TIMEOUT", 504);
    }
    throw error;
  }

  if (response.status === 401) {
    throw new A2AClientError(
      "The bearer token was rejected by the agent",
      "UNAUTHORIZED",
      401,
    );
  }
  if (!response.ok) {
    throw new A2AClientError(
      `A2A request failed with HTTP ${response.status}`,
      "NETWORK",
      502,
    );
  }

  if (!streaming) {
    const payload = await response.json();
    const result = extractAssistantText(payload);
    await input.onEvent({
      ...baseEvent(agent, protocol),
      state: "completed",
      remoteText: result.text,
      responseText: result.text,
      taskId: result.taskId,
      contextId: result.contextId,
      rawEvents: appendRawA2AEvent([], payload),
    });
    return {
      ...result,
      terminalState: "completed",
      protocol,
    };
  }

  if (!response.body) {
    throw new A2AClientError("A2A stream did not include a body", "INVALID_RESPONSE", 502);
  }

  let latestText = "";
  let taskId: string | undefined;
  let contextId: string | undefined;
  let terminalState: RemoteAgentResult["terminalState"] | undefined;
  let rawEvents: unknown[] = [];
  let responseSource: DelegationEvent["responseSource"];

  await parseSseStream(
    response.body,
    async (payload) => {
      const event = parseStreamingEvent(payload);
      rawEvents = appendRawA2AEvent(rawEvents, payload);
      const sourceChanged = Boolean(
        event.responseSource &&
        responseSource &&
        event.responseSource !== responseSource,
      );
      latestText = appendRemoteResponseText(
        sourceChanged ? "" : latestText,
        event.responseText || "",
        event.responseAppend,
      );
      responseSource = event.responseSource || responseSource;
      taskId = event.taskId || taskId;
      contextId = event.contextId || contextId;
      if (isTerminalState(event.state)) {
        terminalState = event.state;
      }
      await input.onEvent({
        ...baseEvent(agent, protocol),
        state: event.state,
        detail: event.detail,
        responseText: event.responseText,
        responseAppend: event.responseAppend,
        responseSource: event.responseSource,
        taskId,
        contextId,
        rawEvents,
      });
    },
    signal,
  );

  if (!terminalState) {
    throw new A2AClientError("A2A stream ended before a terminal state", "INVALID_RESPONSE", 502);
  }
  if (!latestText && terminalState === "completed") {
    throw new A2AClientError("A2A response did not include assistant text", "INVALID_RESPONSE");
  }

  return {
    text: latestText,
    taskId,
    contextId,
    terminalState,
    protocol,
  };
}
