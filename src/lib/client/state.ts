import type {
  AgentCardSummary,
  ChatMessage,
  ClientState,
  ConnectionMetadata,
  RawAgentCard,
  Session,
} from "@/lib/types";

export type ClientAction =
  | { type: "state.loaded"; state: ClientState }
  | { type: "connection.saved"; connection: ConnectionMetadata }
  | { type: "connection.deleted"; connectionId: string }
  | { type: "connection.selected"; connectionId: string }
  | {
      type: "agent-card.saved";
      connectionId: string;
      agentCard: AgentCardSummary;
      rawAgentCard: RawAgentCard;
      checkedAt: string;
    }
  | { type: "agent-card.failed"; connectionId: string; checkedAt: string }
  | { type: "session.created"; session: Session }
  | { type: "session.selected"; sessionId: string }
  | { type: "message.added"; message: ChatMessage }
  | { type: "message.updated"; message: ChatMessage };

export function createSessionTitle(message: string): string {
  const cleaned = message.trim().replace(/\s+/g, " ");
  if (!cleaned) {
    return "New chat";
  }
  return cleaned.length > 48 ? `${cleaned.slice(0, 45)}...` : cleaned;
}

export function clientReducer(state: ClientState, action: ClientAction): ClientState {
  switch (action.type) {
    case "state.loaded":
      return action.state;
    case "connection.saved": {
      const exists = state.connections.some((connection) => connection.id === action.connection.id);
      return {
        ...state,
        connections: exists
          ? state.connections.map((connection) =>
              connection.id === action.connection.id ? action.connection : connection,
            )
          : [...state.connections, action.connection],
        selectedConnectionId: action.connection.id,
      };
    }
    case "connection.deleted": {
      const removedSessionIds = new Set(
        state.sessions
          .filter((session) => session.connectionId === action.connectionId)
          .map((session) => session.id),
      );
      const connections = state.connections.filter(
        (connection) => connection.id !== action.connectionId,
      );
      const sessions = state.sessions.filter(
        (session) => session.connectionId !== action.connectionId,
      );
      return {
        ...state,
        connections,
        sessions,
        messages: state.messages.filter((message) => !removedSessionIds.has(message.sessionId)),
        selectedConnectionId:
          state.selectedConnectionId === action.connectionId
            ? connections[0]?.id
            : state.selectedConnectionId,
        selectedSessionId: removedSessionIds.has(state.selectedSessionId || "")
          ? undefined
          : state.selectedSessionId,
      };
    }
    case "connection.selected":
      return { ...state, selectedConnectionId: action.connectionId, selectedSessionId: undefined };
    case "agent-card.saved":
      return {
        ...state,
        connections: state.connections.map((connection) =>
          connection.id === action.connectionId
            ? {
                ...connection,
                agentCard: action.agentCard,
                rawAgentCard: action.rawAgentCard,
                discoveryStatus: "available",
                lastCheckedAt: action.checkedAt,
                updatedAt: action.checkedAt,
              }
            : connection,
        ),
      };
    case "agent-card.failed":
      return {
        ...state,
        connections: state.connections.map((connection) =>
          connection.id === action.connectionId
            ? {
                ...connection,
                discoveryStatus: "failed",
                lastCheckedAt: action.checkedAt,
                updatedAt: action.checkedAt,
              }
            : connection,
        ),
      };
    case "session.created":
      return {
        ...state,
        sessions: [action.session, ...state.sessions],
        selectedSessionId: action.session.id,
        selectedConnectionId: action.session.connectionId,
      };
    case "session.selected":
      return { ...state, selectedSessionId: action.sessionId };
    case "message.added":
      return { ...state, messages: [...state.messages, action.message] };
    case "message.updated":
      return {
        ...state,
        messages: state.messages.map((message) =>
          message.id === action.message.id ? action.message : message,
        ),
      };
    default:
      return state;
  }
}
