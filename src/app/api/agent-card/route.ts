import { NextResponse } from "next/server";
import { normalizeAgentCard } from "@/lib/a2a/protocol";
import {
  isInvalidRequestError,
  isTimeoutError,
  jsonError,
  normalizeBaseUrl,
  readJsonBody,
} from "@/lib/server/http";
import type { ConnectionMetadata } from "@/lib/types";

export async function POST(request: Request): Promise<NextResponse> {
  let body: { connection: ConnectionMetadata };
  try {
    body = await readJsonBody<{ connection: ConnectionMetadata }>(request);
  } catch {
    return jsonError("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  try {
    const baseUrl = normalizeBaseUrl(body.connection.baseUrl);
    const response = await fetch(`${baseUrl}/.well-known/agent-card.json`, {
      method: "GET",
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
