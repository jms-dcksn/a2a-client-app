import { NextResponse } from "next/server";
import { normalizeAgentCard } from "@/lib/a2a/protocol";
import {
  isInvalidRequestError,
  isTimeoutError,
  jsonError,
  normalizeBaseUrl,
  readJsonBody,
} from "@/lib/server/http";
import { resolveConnectionBearerToken } from "@/lib/server/connection-auth";
import type { ConnectionInput } from "@/lib/types";

export async function POST(request: Request): Promise<NextResponse> {
  let body: { connection: ConnectionInput };
  try {
    body = await readJsonBody<{ connection: ConnectionInput }>(request);
  } catch {
    return jsonError("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  try {
    const baseUrl = normalizeBaseUrl(body.connection.baseUrl);
    const token = body.connection.sendBearerTokenOnDiscovery
      ? await resolveConnectionBearerToken(body.connection, baseUrl)
      : undefined;
    if (body.connection.sendBearerTokenOnDiscovery && !token) {
      return jsonError("MISSING_TOKEN", "This agent requires a bearer token", 401);
    }
    const response = await fetch(`${baseUrl}/.well-known/agent-card.json`, {
      method: "GET",
      ...(token
        ? { headers: { Authorization: `Bearer ${token}` } }
        : {}),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      return jsonError(
        "DISCOVERY_FAILED",
        `Could not read agent card from ${baseUrl}: HTTP ${response.status}`,
        502,
      );
    }

    const rawAgentCard = await response.json();
    if (
      !rawAgentCard ||
      typeof rawAgentCard !== "object" ||
      Array.isArray(rawAgentCard)
    ) {
      return jsonError(
        "DISCOVERY_FAILED",
        "Agent discovery returned invalid JSON: expected an object",
        502,
      );
    }
    const agentCard = normalizeAgentCard(rawAgentCard);
    return NextResponse.json({ agentCard, rawAgentCard });
  } catch (error) {
    if (isInvalidRequestError(error)) {
      return jsonError("INVALID_REQUEST", error.message, 400);
    }

    if (isTimeoutError(error)) {
      return jsonError("TIMEOUT", "Agent discovery timed out", 504);
    }

    const message = error instanceof Error ? error.message : "Could not read agent card";
    return jsonError("DISCOVERY_FAILED", message, 502);
  }
}
