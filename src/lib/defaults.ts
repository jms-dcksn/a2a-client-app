import type { ConnectionMetadata } from "./types";

export const DEFAULT_CONNECTION_ID = "default-uipath-web-search-agent";
export const DEFAULT_AGENT_NAME = "UiPath Web Search Agent";
export const DEFAULT_AGENT_URL = "https://tidy-log-6164.fly.dev";

export function getDefaultConnection(
  now = "2026-07-09T00:00:00.000Z",
): ConnectionMetadata {
  return {
    id: DEFAULT_CONNECTION_ID,
    name: DEFAULT_AGENT_NAME,
    baseUrl: DEFAULT_AGENT_URL,
    authMode: "bearer",
    hasToken: false,
    sendBearerTokenOnDiscovery: false,
    createdAt: now,
    updatedAt: now,
    discoveryStatus: "not_checked",
  };
}
