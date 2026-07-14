import { getServerConfig } from "@/lib/server/env";
import { normalizeBaseUrl } from "@/lib/server/http";
import { readConnectionToken } from "@/lib/server/token-cookies";
import type { ConnectionInput } from "@/lib/types";

type ConnectionAuthInput = Pick<
  ConnectionInput,
  "id" | "baseUrl" | "authMode" | "bearerToken"
>;

export async function resolveConnectionBearerToken(
  connection: ConnectionAuthInput,
  normalizedBaseUrl: string,
): Promise<string | undefined> {
  if (connection.authMode !== "bearer") {
    return undefined;
  }

  const submittedToken = connection.bearerToken?.trim();
  if (submittedToken) {
    return submittedToken;
  }

  const config = getServerConfig();
  if (
    connection.id === config.defaultAgent.id &&
    config.defaultAgent.bearerToken
  ) {
    try {
      if (normalizeBaseUrl(config.defaultAgent.baseUrl) === normalizedBaseUrl) {
        return config.defaultAgent.bearerToken;
      }
    } catch {
      return undefined;
    }
  }

  return connection.id
    ? readConnectionToken(connection.id, normalizedBaseUrl)
    : undefined;
}
