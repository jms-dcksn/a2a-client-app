import {
  ToolLoopAgent,
  createAgentUIStream,
  createUIMessageStream,
  createUIMessageStreamResponse,
  stepCountIs,
} from "ai";
import { buildOrchestratorInstructions } from "@/lib/agent/catalog";
import { createRemoteAgentTools } from "@/lib/agent/tools";
import type {
  AgentChatRequest,
  AgentUIMessage,
  DelegationEvent,
  DiscoveredRemoteAgent,
  RemoteContextMap,
} from "@/lib/agent/types";
import { discoverRemoteAgent } from "@/lib/server/a2a-remote";
import { getOrchestratorConfig } from "@/lib/server/env";
import {
  InvalidRequestError,
  jsonError,
  normalizeBaseUrl,
} from "@/lib/server/http";
import type { ConnectionMetadata } from "@/lib/types";

export const maxDuration = 240;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function parseConnections(value: unknown): ConnectionMetadata[] {
  if (!Array.isArray(value) || value.length > 20) {
    throw new InvalidRequestError("Connections must be an array of at most 20 items");
  }

  return value.map((item) => {
    const record = asRecord(item);
    const id = typeof record.id === "string" ? record.id.trim() : "";
    const name = typeof record.name === "string" ? record.name.trim() : "";
    const authMode = record.authMode;
    if (!id || !name || (authMode !== "none" && authMode !== "bearer")) {
      throw new InvalidRequestError("Each connection requires an id, name, and auth mode");
    }
    const baseUrl = normalizeBaseUrl(String(record.baseUrl || ""));
    return {
      id: id.slice(0, 200),
      name: name.slice(0, 200),
      baseUrl,
      authMode: record.sendBearerTokenOnDiscovery === true ? "bearer" : authMode,
      hasToken: record.hasToken === true,
      sendBearerTokenOnDiscovery: record.sendBearerTokenOnDiscovery === true,
      createdAt: typeof record.createdAt === "string" ? record.createdAt : "",
      updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
      discoveryStatus: record.discoveryStatus === "available"
        ? "available"
        : record.discoveryStatus === "failed"
          ? "failed"
          : "not_checked",
    };
  });
}

function parseContexts(value: unknown): RemoteContextMap {
  const contexts: RemoteContextMap = {};
  for (const [connectionId, contextId] of Object.entries(asRecord(value))) {
    if (
      connectionId.length <= 200 &&
      typeof contextId === "string" &&
      contextId.trim() &&
      contextId.length <= 500
    ) {
      contexts[connectionId] = contextId;
    }
  }
  return contexts;
}

function parseRequestBody(value: unknown): AgentChatRequest {
  const record = asRecord(value);
  const sessionId = typeof record.sessionId === "string" ? record.sessionId.trim() : "";
  if (!sessionId) {
    throw new InvalidRequestError("Session ID is required");
  }
  if (!Array.isArray(record.messages) || record.messages.length === 0) {
    throw new InvalidRequestError("At least one chat message is required");
  }
  if (record.messages.length > 500) {
    throw new InvalidRequestError("Chat history is limited to 500 messages");
  }
  for (const message of record.messages) {
    const candidate = asRecord(message);
    if (
      typeof candidate.id !== "string" ||
      !["system", "user", "assistant"].includes(String(candidate.role)) ||
      !Array.isArray(candidate.parts)
    ) {
      throw new InvalidRequestError("Chat messages must use the AI SDK UI message shape");
    }
  }

  return {
    sessionId: sessionId.slice(0, 200),
    messages: record.messages as AgentUIMessage[],
    connections: parseConnections(record.connections),
    remoteContexts: parseContexts(record.remoteContexts),
  };
}

function sanitizeError(error: unknown): { code: string; message: string } {
  const record = asRecord(error);
  const code = typeof record.code === "string" ? record.code : "DISCOVERY_FAILED";
  const message = error instanceof Error
    ? error.message
        .replace(/(Authorization:\s*Bearer)\s+\S+/gi, "$1 [redacted]")
        .replace(/Bearer\s+(?=[A-Za-z0-9_-]{12,})\S+/g, "Bearer [redacted]")
        .slice(0, 500)
    : "Agent discovery failed";
  return { code, message };
}

async function readBody(request: Request): Promise<AgentChatRequest> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new InvalidRequestError("Request body must be valid JSON");
  }
  return parseRequestBody(value);
}

export async function POST(request: Request): Promise<Response> {
  let body: AgentChatRequest;
  try {
    body = await readBody(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid request";
    return jsonError("INVALID_REQUEST", message, 400);
  }

  const config = getOrchestratorConfig();
  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(config.turnTimeoutMs),
  ]);

  const stream = createUIMessageStream<AgentUIMessage>({
    originalMessages: body.messages,
    async execute({ writer }) {
      const agents: DiscoveredRemoteAgent[] = [];
      const discoveries = await Promise.allSettled(
        body.connections.map((connection) => discoverRemoteAgent(connection, signal)),
      );

      discoveries.forEach((result, index) => {
        const connection = body.connections[index];
        if (result.status === "fulfilled") {
          agents.push(result.value);
          return;
        }

        const failure = sanitizeError(result.reason);
        const event: DelegationEvent = {
          connectionId: connection.id,
          agentName: connection.name,
          delegationId: `discovery-${connection.id}`,
          state: "discovery_failed",
          detail: failure.message,
          errorCode: failure.code,
        };
        writer.write({
          type: "data-delegation",
          id: event.delegationId,
          data: event,
        });
      });

      const tools = createRemoteAgentTools({
        agents,
        contexts: body.remoteContexts || {},
        writer,
        maxDelegations: config.maxDelegations,
        signal,
      });
      const agent = new ToolLoopAgent({
        model: config.model,
        instructions: buildOrchestratorInstructions(agents),
        tools,
        stopWhen: stepCountIs(config.maxSteps),
      });
      const agentStream = await createAgentUIStream({
        agent,
        uiMessages: body.messages,
        abortSignal: signal,
        timeout: { totalMs: config.turnTimeoutMs },
      });
      writer.merge(agentStream);
    },
    onError(error) {
      return sanitizeError(error).message || "The front-end agent request failed";
    },
  });

  return await createUIMessageStreamResponse({ stream });
}
