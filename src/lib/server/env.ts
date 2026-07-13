import { DEFAULT_AGENT_NAME, DEFAULT_AGENT_URL, DEFAULT_CONNECTION_ID } from "@/lib/defaults";

const COOKIE_SECRET_MIN_BYTES = 32;
const encoder = new TextEncoder();

export interface ServerConfig {
  cookieSecret?: string;
  defaultAgent: {
    id: string;
    name: string;
    baseUrl: string;
    bearerToken?: string;
  };
}

export function validateCookieSecret(secret?: string): string | undefined {
  if (secret === undefined) {
    return undefined;
  }

  if (encoder.encode(secret).byteLength < COOKIE_SECRET_MIN_BYTES) {
    throw new Error("A2A_COOKIE_SECRET must be at least 32 bytes");
  }

  return secret;
}

export function getServerConfig(): ServerConfig {
  return {
    cookieSecret: validateCookieSecret(process.env.A2A_COOKIE_SECRET),
    defaultAgent: {
      id: DEFAULT_CONNECTION_ID,
      name: process.env.A2A_DEFAULT_AGENT_NAME || DEFAULT_AGENT_NAME,
      baseUrl: process.env.A2A_DEFAULT_AGENT_URL || DEFAULT_AGENT_URL,
      bearerToken: process.env.A2A_DEFAULT_AGENT_BEARER_TOKEN,
    },
  };
}

export function requireCookieSecret(): string {
  const secret = getServerConfig().cookieSecret;
  if (!secret) {
    throw new Error("A2A_COOKIE_SECRET is required for token cookies");
  }
  return secret;
}

export function getOrchestratorConfig() {
  return {
    model: process.env.A2A_ORCHESTRATOR_MODEL || "openai/gpt-5-mini",
    remoteTimeoutMs: 120_000 as const,
    turnTimeoutMs: 240_000 as const,
    maxSteps: 6 as const,
    maxDelegations: 3 as const,
  };
}
