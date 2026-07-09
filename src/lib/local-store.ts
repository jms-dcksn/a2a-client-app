import { getDefaultConnection } from "./defaults";
import type { ClientState } from "./types";

export const CLIENT_STATE_KEY = "a2a-client-state";

const EMPTY_STATE: ClientState = {
  connections: [],
  sessions: [],
  messages: [],
  selectedConnectionId: undefined,
  selectedSessionId: undefined,
};

export function loadClientState(storage: Storage): ClientState {
  const raw = storage.getItem(CLIENT_STATE_KEY);
  if (!raw) {
    const defaultConnection = getDefaultConnection();
    return {
      ...EMPTY_STATE,
      connections: [defaultConnection],
      selectedConnectionId: defaultConnection.id,
    };
  }

  try {
    const parsed = JSON.parse(raw) as ClientState;
    const connections =
      Array.isArray(parsed.connections) && parsed.connections.length > 0
        ? parsed.connections
        : [getDefaultConnection()];

    return {
      connections,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      selectedConnectionId: parsed.selectedConnectionId ?? connections[0]?.id,
      selectedSessionId: parsed.selectedSessionId,
    };
  } catch {
    const defaultConnection = getDefaultConnection();
    return {
      ...EMPTY_STATE,
      connections: [defaultConnection],
      selectedConnectionId: defaultConnection.id,
    };
  }
}

export function saveClientState(storage: Storage, state: ClientState): void {
  storage.setItem(CLIENT_STATE_KEY, JSON.stringify(state));
}
