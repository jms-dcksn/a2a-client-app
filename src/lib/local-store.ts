import { getDefaultConnection } from "./defaults";
import { sanitizeRawA2AEvents } from "./a2a/raw-events";
import type {
  AgentUIMessage,
  DelegationEvent,
  DelegationState,
  RemoteAgentResponse,
} from "./agent/types";
import type {
  AgentSession,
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
  chatMode: "direct",
  agentSessions: [],
  agentMessages: {},
  selectedAgentSessionId: undefined,
};

const AGENT_SESSION_LIMIT = 50;
const AGENT_MESSAGE_LIMIT = 500;
const AGENT_PART_LIMIT = 100;
const TEXT_LIMIT = 20_000;
const SENSITIVE_KEY = /authorization|cookie|token|secret|api[_-]?key/i;
const DELEGATION_STATES = new Set<DelegationState>([
  "discovery_failed",
  "delegated",
  "waiting",
  "submitted",
  "working",
  "artifact",
  "completed",
  "failed",
  "canceled",
  "rejected",
  "interrupted",
]);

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
  const jsonRpcProtocolVersion = readString(record, "jsonRpcProtocolVersion");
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
    capabilities: {
      streaming: asRecord(record.capabilities).streaming === true,
    },
    jsonRpcUrl: readString(record, "jsonRpcUrl"),
    jsonRpcProtocolVersion:
      jsonRpcProtocolVersion === "0.3" || jsonRpcProtocolVersion === "1.0"
        ? jsonRpcProtocolVersion
        : undefined,
    httpJsonUrl: readString(record, "httpJsonUrl"),
  };
}

function sanitizeAgentSession(value: unknown): AgentSession | undefined {
  const record = asRecord(value);
  const id = readString(record, "id");
  const title = readString(record, "title");
  const createdAt = readString(record, "createdAt");
  const updatedAt = readString(record, "updatedAt");
  if (!id || !title || !createdAt || !updatedAt) {
    return undefined;
  }
  return {
    id: id.slice(0, 200),
    title: title.slice(0, 200),
    createdAt,
    updatedAt,
  };
}

function sanitizeJsonValue(value: unknown, depth = 0): unknown {
  if (depth > 5) {
    return undefined;
  }
  if (typeof value === "string") {
    return value.slice(0, TEXT_LIMIT);
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 50)
      .map((item) => sanitizeJsonValue(item, depth + 1))
      .filter((item) => item !== undefined);
  }
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value).slice(0, 50)) {
      if (SENSITIVE_KEY.test(key)) {
        continue;
      }
      const sanitized = sanitizeJsonValue(item, depth + 1);
      if (sanitized !== undefined) {
        result[key.slice(0, 100)] = sanitized;
      }
    }
    return result;
  }
  return undefined;
}

function sanitizeDelegation(value: unknown): DelegationEvent | undefined {
  const record = asRecord(value);
  const delegationId = readString(record, "delegationId");
  const connectionId = readString(record, "connectionId");
  const agentName = readString(record, "agentName");
  const state = readString(record, "state") as DelegationState | undefined;
  if (
    !delegationId ||
    !connectionId ||
    !agentName ||
    !state ||
    !DELEGATION_STATES.has(state)
  ) {
    return undefined;
  }

  const protocol = readString(record, "protocol");
  const progressStates = Array.isArray(record.progressStates)
    ? record.progressStates
        .slice(0, 50)
        .filter(
          (item): item is DelegationState =>
            typeof item === "string" &&
            DELEGATION_STATES.has(item as DelegationState),
        )
    : [];
  const rawEvents = sanitizeRawA2AEvents(record.rawEvents);
  return {
    delegationId: delegationId.slice(0, 200),
    connectionId: connectionId.slice(0, 200),
    agentName: agentName.slice(0, 200),
    state,
    detail: readString(record, "detail")?.slice(0, TEXT_LIMIT),
    taskId: readString(record, "taskId")?.slice(0, 500),
    contextId: readString(record, "contextId")?.slice(0, 500),
    skillId: readString(record, "skillId")?.slice(0, 160),
    remoteText: readString(record, "remoteText")?.slice(0, TEXT_LIMIT),
    protocol: protocol === "streaming" || protocol === "unary"
      ? protocol
      : undefined,
    errorCode: readString(record, "errorCode")?.slice(0, 100),
    progressStates: progressStates.length ? progressStates : undefined,
    rawEvents: rawEvents.length ? rawEvents : undefined,
  };
}

function sanitizeRemoteAgentResponse(value: unknown): RemoteAgentResponse | undefined {
  const record = asRecord(value);
  const delegationId = readString(record, "delegationId");
  const connectionId = readString(record, "connectionId");
  const agentName = readString(record, "agentName");
  const text = readString(record, "text");
  const state = readString(record, "state");
  if (
    !delegationId ||
    !connectionId ||
    !agentName ||
    !text ||
    (state !== "streaming" && state !== "complete" && state !== "failed")
  ) {
    return undefined;
  }

  return {
    delegationId: delegationId.slice(0, 200),
    connectionId: connectionId.slice(0, 200),
    agentName: agentName.slice(0, 200),
    text: text.slice(0, TEXT_LIMIT),
    state,
  };
}

function sanitizeAgentPart(value: unknown): AgentUIMessage["parts"][number] | undefined {
  const record = asRecord(value);
  const type = readString(record, "type");
  if (type === "text") {
    const text = readString(record, "text");
    return text === undefined ? undefined : { type: "text", text: text.slice(0, TEXT_LIMIT) };
  }
  if (type === "step-start") {
    return { type: "step-start" };
  }
  if (type === "data-delegation") {
    const data = sanitizeDelegation(record.data);
    if (!data) {
      return undefined;
    }
    return {
      type: "data-delegation",
      id: readString(record, "id")?.slice(0, 200),
      data,
    };
  }
  if (type === "data-remote-response") {
    const data = sanitizeRemoteAgentResponse(record.data);
    if (!data) {
      return undefined;
    }
    return {
      type: "data-remote-response",
      id: readString(record, "id")?.slice(0, 200),
      data,
    };
  }
  if (type?.startsWith("tool-")) {
    const toolCallId = readString(record, "toolCallId");
    const state = readString(record, "state");
    if (!toolCallId || !state) {
      return undefined;
    }
    const part: Record<string, unknown> = {
      type: type.slice(0, 120),
      toolCallId: toolCallId.slice(0, 200),
      state: state.slice(0, 80),
    };
    for (const key of ["input", "output"] as const) {
      const sanitized = sanitizeJsonValue(record[key]);
      if (sanitized !== undefined) {
        part[key] = sanitized;
      }
    }
    const errorText = readString(record, "errorText");
    if (errorText) {
      part.errorText = errorText.slice(0, TEXT_LIMIT);
    }
    return part as AgentUIMessage["parts"][number];
  }
  return undefined;
}

function sanitizeAgentMessage(value: unknown): AgentUIMessage | undefined {
  const record = asRecord(value);
  const id = readString(record, "id");
  const role = readString(record, "role");
  if (!id || (role !== "user" && role !== "assistant" && role !== "system")) {
    return undefined;
  }
  const parts = Array.isArray(record.parts)
    ? record.parts
        .slice(0, AGENT_PART_LIMIT)
        .map(sanitizeAgentPart)
        .filter((part): part is NonNullable<typeof part> => Boolean(part))
    : [];
  if (parts.length === 0) {
    return undefined;
  }
  return { id: id.slice(0, 200), role, parts };
}

function sanitizeAgentMessages(
  value: unknown,
  sessions: AgentSession[],
): Record<string, AgentUIMessage[]> {
  const record = asRecord(value);
  const sessionIds = new Set(sessions.map((session) => session.id));
  const messages: Record<string, AgentUIMessage[]> = {};
  let remaining = AGENT_MESSAGE_LIMIT;
  for (const [sessionId, rawMessages] of Object.entries(record)) {
    if (!sessionIds.has(sessionId) || !Array.isArray(rawMessages) || remaining <= 0) {
      continue;
    }
    const sanitized = rawMessages
      .slice(0, remaining)
      .map(sanitizeAgentMessage)
      .filter((message): message is AgentUIMessage => Boolean(message));
    messages[sessionId] = sanitized;
    remaining -= sanitized.length;
  }
  return messages;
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
    sendBearerTokenOnDiscovery: readBoolean(record, "sendBearerTokenOnDiscovery") === true,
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
      sendBearerTokenOnDiscovery: sameBaseUrl
        ? connection.sendBearerTokenOnDiscovery
        : defaultConnection.sendBearerTokenOnDiscovery,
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
  const agentSessions = Array.isArray(parsed.agentSessions)
    ? parsed.agentSessions
        .slice(0, AGENT_SESSION_LIMIT)
        .map(sanitizeAgentSession)
        .filter((session): session is AgentSession => Boolean(session))
    : [];
  const selectedAgentSessionId = readString(parsed, "selectedAgentSessionId");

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
    chatMode: readString(parsed, "chatMode") === "agent" ? "agent" : "direct",
    agentSessions,
    agentMessages: sanitizeAgentMessages(parsed.agentMessages, agentSessions),
    selectedAgentSessionId: agentSessions.some(
      (session) => session.id === selectedAgentSessionId,
    )
      ? selectedAgentSessionId
      : agentSessions[0]?.id,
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
