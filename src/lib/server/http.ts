import { isIP } from "node:net";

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

function shouldBlockPrivateNetwork(options?: { blockPrivateNetwork?: boolean }): boolean {
  return options?.blockPrivateNetwork ?? process.env.NODE_ENV === "production";
}

function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
}

function isPrivateIpv4Hostname(hostname: string): boolean {
  const octets = hostname.split(".").map((segment) => Number.parseInt(segment, 10));
  if (octets.length !== 4 || octets.some((octet) => Number.isNaN(octet))) {
    return false;
  }

  const [first, second] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    first >= 224 ||
    hostname === "255.255.255.255"
  );
}

function isPrivateIpv6Hostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb")
  );
}

function isPrivateNetworkHostname(hostname: string): boolean {
  const normalized = normalizeHostname(hostname);
  if (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized === "host.docker.internal" ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".localdomain") ||
    normalized.endsWith(".internal") ||
    normalized.endsWith(".home") ||
    normalized.endsWith(".lan")
  ) {
    return true;
  }

  if (!normalized.includes(".") && isIP(normalized) === 0) {
    return true;
  }

  const ipVersion = isIP(normalized);
  if (ipVersion === 4) {
    return isPrivateIpv4Hostname(normalized);
  }
  if (ipVersion === 6) {
    return isPrivateIpv6Hostname(normalized);
  }

  return false;
}

export function normalizeBaseUrl(
  baseUrl: string,
  options?: { blockPrivateNetwork?: boolean },
): string {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new InvalidRequestError("Base URL must be absolute");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new InvalidRequestError("Base URL must use http or https");
  }

  if (shouldBlockPrivateNetwork(options) && isPrivateNetworkHostname(parsed.hostname)) {
    throw new InvalidRequestError("Base URL must not target a private network host");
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

export function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

export function safeConnection(input: {
  id?: string;
  name: string;
  baseUrl: string;
  authMode: "none" | "bearer";
  hasToken: boolean;
  sendBearerTokenOnDiscovery?: boolean;
  now?: string;
}): ConnectionMetadata {
  const now = input.now || new Date().toISOString();

  return {
    id: input.id || crypto.randomUUID(),
    name: input.name.trim(),
    baseUrl: normalizeBaseUrl(input.baseUrl),
    authMode: input.authMode,
    hasToken: input.hasToken,
    sendBearerTokenOnDiscovery: input.sendBearerTokenOnDiscovery === true,
    createdAt: now,
    updatedAt: now,
    discoveryStatus: "not_checked",
  };
}
