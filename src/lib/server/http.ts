import { NextResponse } from "next/server";
import type { ConnectionMetadata } from "@/lib/types";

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
    throw new Error("Base URL must be absolute");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Base URL must use http or https");
  }

  return parsed.toString().replace(/\/+$/, "");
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
