import { DEFAULT_AGENT_NAME, DEFAULT_AGENT_URL, DEFAULT_CONNECTION_ID } from "@/lib/defaults";

export interface ServerConfig {
  cookieSecret?: string;
  defaultAgent: {
    id: string;
    name: string;
    baseUrl: string;
    bearerToken?: string;
  };
}

export function getServerConfig(): ServerConfig {
  return {
    cookieSecret: process.env.A2A_COOKIE_SECRET,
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
