import { NextResponse } from "next/server";
import type { ConnectionMetadata } from "@/lib/types";

export class InvalidRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidRequestError";
  }
}

export function jsonError(code: string, message: string, status: number): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new Error("Request body must be valid JSON");
  }
}

export function normalizeBaseUrl(baseUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new InvalidRequestError("Base URL must be absolute");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new InvalidRequestError("Base URL must use http or https");
  }

  return parsed.toString().replace(/\/+$/, "");
}

export function resolveAllowedJsonRpcUrl(jsonRpcUrl: string, normalizedBaseUrl: string): string {
  let resolved: URL;
  try {
    resolved = new URL(jsonRpcUrl, normalizedBaseUrl);
  } catch {
    throw new InvalidRequestError("Discovered JSON-RPC URL must be absolute or root-relative");
  }

  if (resolved.origin !== new URL(normalizedBaseUrl).origin) {
    throw new InvalidRequestError(
      "Discovered JSON-RPC URL origin must match the connection base URL origin",
    );
  }

  return resolved.toString();
}

export function isInvalidRequestError(error: unknown): error is InvalidRequestError {
  return error instanceof InvalidRequestError;
}

export function safeConnection(input: {
  id?: string;
  name: string;
  baseUrl: string;
  authMode: "none" | "bearer";
  hasToken: boolean;
  now?: string;
}): ConnectionMetadata {
  const now = input.now || new Date().toISOString();

  return {
    id: input.id || crypto.randomUUID(),
    name: input.name.trim(),
    baseUrl: normalizeBaseUrl(input.baseUrl),
    authMode: input.authMode,
    hasToken: input.hasToken,
    createdAt: now,
    updatedAt: now,
  };
}
