import { getDefaultConnection } from "./defaults";
import type {
  AgentCardSummary,
  AgentSkillSummary,
  ChatMessage,
  ClientState,
  ConnectionMetadata,
  RawAgentCard,
  Session,
} from "./types";

export const CLIENT_STATE_KEY = "a2a-client-state";

const EMPTY_STATE: ClientState = {
  connections: [],
  sessions: [],
  messages: [],
  selectedConnectionId: undefined,
  selectedSessionId: undefined,
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean | undefined {
  const value = record[key];
  return typeof value === "boolean" ? value : undefined;
}

function sanitizeSkill(value: unknown): AgentSkillSummary | undefined {
  const record = asRecord(value);
  const id = readString(record, "id");
  const name = readString(record, "name");
  if (!id || !name) {
    return undefined;
  }

  return {
    id,
    name,
    description: readString(record, "description"),
  };
}

function sanitizeAgentCard(value: unknown): AgentCardSummary | undefined {
  const record = asRecord(value);
  const name = readString(record, "name");
  if (!name) {
    return undefined;
  }

  return {
    name,
    description: readString(record, "description"),
    providerName: readString(record, "providerName"),
    version: readString(record, "version"),
    skills: Array.isArray(record.skills)
      ? record.skills
          .map(sanitizeSkill)
          .filter((skill): skill is NonNullable<ReturnType<typeof sanitizeSkill>> => Boolean(skill))
      : [],
    jsonRpcUrl: readString(record, "jsonRpcUrl"),
    httpJsonUrl: readString(record, "httpJsonUrl"),
  };
}

function sanitizeRawAgentCard(value: unknown): RawAgentCard | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as RawAgentCard;
}

function sanitizeConnection(value: unknown): ConnectionMetadata | undefined {
  const record = asRecord(value);
  const id = readString(record, "id");
  const name = readString(record, "name");
  const baseUrl = readString(record, "baseUrl");
  const authMode = readString(record, "authMode");
  const hasToken = readBoolean(record, "hasToken");
  const createdAt = readString(record, "createdAt");
  const updatedAt = readString(record, "updatedAt");
  if (
    !id ||
    !name ||
    !baseUrl ||
    (authMode !== "none" && authMode !== "bearer") ||
    hasToken === undefined ||
    !createdAt ||
    !updatedAt
  ) {
    return undefined;
  }

  const agentCard = sanitizeAgentCard(record.agentCard);
  const rawDiscoveryStatus = readString(record, "discoveryStatus");
  const discoveryStatus =
    rawDiscoveryStatus === "not_checked" ||
    rawDiscoveryStatus === "available" ||
    rawDiscoveryStatus === "failed"
      ? rawDiscoveryStatus
      : agentCard
        ? "available"
        : "not_checked";

  return {
    id,
    name,
    baseUrl,
    authMode,
    hasToken,
    createdAt,
    updatedAt,
    agentCard,
    rawAgentCard: sanitizeRawAgentCard(record.rawAgentCard),
    discoveryStatus,
    lastCheckedAt: readString(record, "lastCheckedAt"),
  };
}

function sanitizeSession(value: unknown): Session | undefined {
  const record = asRecord(value);
  const id = readString(record, "id");
  const connectionId = readString(record, "connectionId");
  const title = readString(record, "title");
  const createdAt = readString(record, "createdAt");
  const updatedAt = readString(record, "updatedAt");
  if (!id || !connectionId || !title || !createdAt || !updatedAt) {
    return undefined;
  }

  return { id, connectionId, title, createdAt, updatedAt };
}

function sanitizeMessage(value: unknown): ChatMessage | undefined {
  const record = asRecord(value);
  const id = readString(record, "id");
  const sessionId = readString(record, "sessionId");
  const role = readString(record, "role");
  const content = readString(record, "content");
  const status = readString(record, "status");
  const createdAt = readString(record, "createdAt");
  if (
    !id ||
    !sessionId ||
    (role !== "user" && role !== "assistant" && role !== "system") ||
    !content ||
    (status !== "pending" && status !== "sent" && status !== "failed") ||
    !createdAt
  ) {
    return undefined;
  }

  return {
    id,
    sessionId,
    role,
    content,
    status,
    createdAt,
    a2aTaskId: readString(record, "a2aTaskId"),
    a2aContextId: readString(record, "a2aContextId"),
    error: readString(record, "error"),
    errorCode: readString(record, "errorCode"),
  };
}

function mergeRuntimeDefault(
  connections: ConnectionMetadata[],
  defaultConnection: ConnectionMetadata,
): ConnectionMetadata[] {
  return connections.map((connection) => {
    if (connection.id !== defaultConnection.id) {
      return connection;
    }

    const sameBaseUrl = connection.baseUrl === defaultConnection.baseUrl;
    return {
      ...connection,
      ...defaultConnection,
      createdAt: connection.createdAt,
      hasToken: sameBaseUrl
        ? connection.hasToken || defaultConnection.hasToken
        : defaultConnection.hasToken,
      agentCard: sameBaseUrl ? connection.agentCard : undefined,
      rawAgentCard: sameBaseUrl ? connection.rawAgentCard : undefined,
      discoveryStatus: sameBaseUrl
        ? connection.discoveryStatus
        : defaultConnection.discoveryStatus,
      lastCheckedAt: sameBaseUrl ? connection.lastCheckedAt : undefined,
    };
  });
}

function sanitizeClientState(
  value: unknown,
  defaultConnection: ConnectionMetadata,
  mergeDefault: boolean,
): ClientState {
  const parsed = asRecord(value);
  const connections = Array.isArray(parsed.connections)
    ? parsed.connections
        .map(sanitizeConnection)
        .filter(
          (
            connection,
          ): connection is NonNullable<ReturnType<typeof sanitizeConnection>> => Boolean(connection),
        )
    : [];
  const safeConnections =
    connections.length > 0
      ? mergeDefault
        ? mergeRuntimeDefault(connections, defaultConnection)
        : connections
      : [defaultConnection];

  return {
    connections: safeConnections,
    sessions: Array.isArray(parsed.sessions)
      ? parsed.sessions
          .map(sanitizeSession)
          .filter(
            (session): session is NonNullable<ReturnType<typeof sanitizeSession>> =>
              Boolean(session),
          )
      : [],
    messages: Array.isArray(parsed.messages)
      ? parsed.messages
          .map(sanitizeMessage)
          .filter(
            (message): message is NonNullable<ReturnType<typeof sanitizeMessage>> =>
              Boolean(message),
          )
      : [],
    selectedConnectionId:
      readString(parsed, "selectedConnectionId") ?? safeConnections[0]?.id,
    selectedSessionId: readString(parsed, "selectedSessionId"),
  };
}

export function loadClientState(
  storage: Storage,
  defaultConnection = getDefaultConnection(),
): ClientState {
  const raw = storage.getItem(CLIENT_STATE_KEY);
  if (!raw) {
    return {
      ...EMPTY_STATE,
      connections: [defaultConnection],
      selectedConnectionId: defaultConnection.id,
    };
  }

  try {
    return sanitizeClientState(JSON.parse(raw), defaultConnection, true);
  } catch {
    return {
      ...EMPTY_STATE,
      connections: [defaultConnection],
      selectedConnectionId: defaultConnection.id,
    };
  }
}

export function saveClientState(storage: Storage, state: ClientState): void {
  storage.setItem(
    CLIENT_STATE_KEY,
    JSON.stringify(sanitizeClientState(state, getDefaultConnection(), false)),
  );
}
