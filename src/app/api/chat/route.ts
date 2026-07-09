import { NextResponse } from "next/server";
import {
  A2AClientError,
  buildSendMessageRequest,
  extractAssistantText,
  normalizeAgentCard,
  selectJsonRpcUrl,
} from "@/lib/a2a/protocol";
import { DEFAULT_CONNECTION_ID } from "@/lib/defaults";
import { jsonError, normalizeBaseUrl, readJsonBody } from "@/lib/server/http";
import { getServerConfig } from "@/lib/server/env";
import { readConnectionToken } from "@/lib/server/token-cookies";
import type { ChatRequestInput } from "@/lib/types";

async function discoverJsonRpcUrl(baseUrl: string): Promise<string> {
  const response = await fetch(`${baseUrl}/.well-known/agent-card.json`, {
    method: "GET",
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    return `${baseUrl}/a2a/jsonrpc`;
  }

  const card = normalizeAgentCard(await response.json(), baseUrl);
  return selectJsonRpcUrl(card, baseUrl);
}

async function resolveBearerToken(connectionId: string): Promise<string | undefined> {
  const config = getServerConfig();
  if (connectionId === DEFAULT_CONNECTION_ID && config.defaultAgent.bearerToken) {
    return config.defaultAgent.bearerToken;
  }

  return readConnectionToken(connectionId);
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: ChatRequestInput;
  try {
    body = await readJsonBody<ChatRequestInput>(request);
  } catch {
    return jsonError("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  if (!body.message?.trim()) {
    return jsonError("INVALID_REQUEST", "Message is required", 400);
  }

  try {
    const baseUrl = normalizeBaseUrl(body.connection.baseUrl);
    const token = await resolveBearerToken(body.connection.id);
    if (body.connection.authMode === "bearer" && !token) {
      return jsonError("MISSING_TOKEN", "This agent requires a bearer token", 401);
    }

    const jsonRpcUrl = body.connection.agentCard?.jsonRpcUrl || (await discoverJsonRpcUrl(baseUrl));
    const a2aResponse = await fetch(jsonRpcUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "A2A-Version": "1.0",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(buildSendMessageRequest({ text: body.message })),
      signal: AbortSignal.timeout(60000),
    });

    if (a2aResponse.status === 401) {
      return jsonError("UNAUTHORIZED", "The bearer token was rejected by the agent", 401);
    }

    if (!a2aResponse.ok) {
      return jsonError("NETWORK", `A2A request failed with HTTP ${a2aResponse.status}`, 502);
    }

    const normalized = extractAssistantText(await a2aResponse.json());
    return NextResponse.json({
      message: {
        id: crypto.randomUUID(),
        sessionId: body.sessionId,
        role: "assistant",
        content: normalized.text,
        status: "sent",
        createdAt: new Date().toISOString(),
        a2aTaskId: normalized.taskId,
        a2aContextId: normalized.contextId,
      },
    });
  } catch (error) {
    if (error instanceof A2AClientError) {
      return jsonError(error.code, error.message, error.status || 502);
    }

    const message = error instanceof Error ? error.message : "A2A request failed";
    return jsonError("NETWORK", message, 502);
  }
}
