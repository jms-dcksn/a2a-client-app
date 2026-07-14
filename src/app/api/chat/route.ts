import { NextResponse } from "next/server";
import {
  A2AClientError,
  buildSendMessageRequest,
  extractAssistantText,
  normalizeAgentCard,
  selectJsonRpcEndpoint,
} from "@/lib/a2a/protocol";
import { resolveConnectionBearerToken } from "@/lib/server/connection-auth";
import {
  isInvalidRequestError,
  isTimeoutError,
  jsonError,
  normalizeBaseUrl,
  readJsonBody,
  resolveAllowedJsonRpcUrl,
} from "@/lib/server/http";
import type { A2AJsonRpcEndpoint, ChatRequestInput } from "@/lib/types";

async function discoverJsonRpcEndpoint(
  baseUrl: string,
  bearerToken?: string,
): Promise<A2AJsonRpcEndpoint> {
  try {
    const response = await fetch(`${baseUrl}/.well-known/agent-card.json`, {
      method: "GET",
      ...(bearerToken
        ? { headers: { Authorization: `Bearer ${bearerToken}` } }
        : {}),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      return { url: `${baseUrl}/a2a/jsonrpc`, protocolVersion: "1.0" };
    }

    const card = normalizeAgentCard(await response.json());
    const endpoint = selectJsonRpcEndpoint(card);
    return {
      ...endpoint,
      url: resolveAllowedJsonRpcUrl(endpoint.url, baseUrl),
    };
  } catch (error) {
    if (error instanceof A2AClientError || isInvalidRequestError(error)) {
      throw error;
    }
    if (isTimeoutError(error)) {
      throw new A2AClientError("Agent request timed out", "TIMEOUT", 504);
    }
    return { url: `${baseUrl}/a2a/jsonrpc`, protocolVersion: "1.0" };
  }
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
    const token =
      body.connection.authMode === "bearer"
        ? await resolveConnectionBearerToken(body.connection, baseUrl)
        : undefined;
    if (
      (body.connection.authMode === "bearer" ||
        body.connection.sendBearerTokenOnDiscovery) &&
      !token
    ) {
      return jsonError("MISSING_TOKEN", "This agent requires a bearer token", 401);
    }

    const jsonRpcEndpoint = await discoverJsonRpcEndpoint(
      baseUrl,
      body.connection.sendBearerTokenOnDiscovery ? token : undefined,
    );
    const a2aResponse = await fetch(jsonRpcEndpoint.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(jsonRpcEndpoint.protocolVersion === "1.0"
          ? { "A2A-Version": "1.0" }
          : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(
        buildSendMessageRequest({
          text: body.message,
          contextId: body.contextId,
          protocolVersion: jsonRpcEndpoint.protocolVersion,
        }),
      ),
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
    if (isInvalidRequestError(error)) {
      const code =
        error.message === "Discovered JSON-RPC URL origin must match the connection base URL origin"
          ? "DISCOVERY_FAILED"
          : "INVALID_REQUEST";
      const status = code === "DISCOVERY_FAILED" ? 502 : 400;
      return jsonError(code, error.message, status);
    }

    if (error instanceof A2AClientError) {
      return jsonError(error.code, error.message, error.status || 502);
    }

    if (isTimeoutError(error)) {
      return jsonError("TIMEOUT", "Agent request timed out", 504);
    }

    const message = error instanceof Error ? error.message : "A2A request failed";
    return jsonError("NETWORK", message, 502);
  }
}
