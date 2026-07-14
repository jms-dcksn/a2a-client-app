import { NextResponse } from "next/server";
import {
  jsonError,
  normalizeBaseUrl,
  readJsonBody,
  safeConnection,
} from "@/lib/server/http";
import {
  clearConnectionToken,
  readConnectionToken,
  saveConnectionToken,
} from "@/lib/server/token-cookies";
import type { ConnectionInput } from "@/lib/types";

export async function POST(request: Request): Promise<NextResponse> {
  let body: ConnectionInput;
  try {
    body = await readJsonBody<ConnectionInput>(request);
  } catch {
    return jsonError("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  if (!body.name?.trim()) {
    return jsonError("INVALID_REQUEST", "Connection name is required", 400);
  }

  if (!body.baseUrl?.trim()) {
    return jsonError("INVALID_REQUEST", "Base URL is required", 400);
  }

  try {
    const token = body.bearerToken?.trim();
    const normalizedBaseUrl = normalizeBaseUrl(body.baseUrl);
    const isBearer =
      Boolean(token) ||
      body.authMode === "bearer" ||
      body.sendBearerTokenOnDiscovery;
    let hasToken = Boolean(token);

    if (!token && body.id) {
      if (isBearer) {
        hasToken = Boolean(await readConnectionToken(body.id, normalizedBaseUrl));
        if (!hasToken) {
          await clearConnectionToken(body.id);
        }
      } else {
        await clearConnectionToken(body.id);
      }
    }

    const connection = safeConnection({
      id: body.id,
      name: body.name,
      baseUrl: normalizedBaseUrl,
      authMode: isBearer ? "bearer" : "none",
      hasToken,
      sendBearerTokenOnDiscovery: body.sendBearerTokenOnDiscovery,
    });

    if (token) {
      await saveConnectionToken(connection.id, token, connection.baseUrl);
    }

    return NextResponse.json({ connection });
  } catch (error) {
    return jsonError(
      "INVALID_REQUEST",
      error instanceof Error ? error.message : "Invalid connection",
      400,
    );
  }
}
