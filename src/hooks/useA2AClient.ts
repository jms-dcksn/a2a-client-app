"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { deleteConnection, fetchAgentCard, saveConnection, sendChatMessage } from "@/lib/client/api";
import { clientReducer, createSessionTitle } from "@/lib/client/state";
import { loadClientState, saveClientState } from "@/lib/local-store";
import type {
  ChatMessage,
  ClientState,
  ConnectionInput,
  ConnectionMetadata,
  Session,
} from "@/lib/types";

const INITIAL_STATE: ClientState = {
  connections: [],
  sessions: [],
  messages: [],
};

export function useA2AClient() {
  const [state, dispatch] = useReducer(clientReducer, INITIAL_STATE);
  const [error, setError] = useState<string | undefined>();
  const hasSkippedInitialSaveRef = useRef(false);
  const isReady =
    state.connections.length > 0 ||
    state.sessions.length > 0 ||
    state.messages.length > 0 ||
    state.selectedConnectionId !== undefined;

  useEffect(() => {
    dispatch({ type: "state.loaded", state: loadClientState(window.localStorage) });
  }, []);

  useEffect(() => {
    if (!hasSkippedInitialSaveRef.current) {
      hasSkippedInitialSaveRef.current = true;
      return;
    }
    saveClientState(window.localStorage, state);
  }, [state]);

  const selectedConnection = useMemo(
    () => state.connections.find((connection) => connection.id === state.selectedConnectionId),
    [state.connections, state.selectedConnectionId],
  );

  const selectedSession = useMemo(
    () => state.sessions.find((session) => session.id === state.selectedSessionId),
    [state.sessions, state.selectedSessionId],
  );

  const visibleSessions = useMemo(
    () => state.sessions.filter((session) => session.connectionId === state.selectedConnectionId),
    [state.sessions, state.selectedConnectionId],
  );

  const visibleMessages = useMemo(
    () => state.messages.filter((message) => message.sessionId === state.selectedSessionId),
    [state.messages, state.selectedSessionId],
  );

  async function saveConnectionAndDiscover(input: ConnectionInput): Promise<void> {
    setError(undefined);
    const connection = await saveConnection(input);
    dispatch({ type: "connection.saved", connection });
    try {
      const agentCard = await fetchAgentCard(connection);
      dispatch({ type: "agent-card.saved", connectionId: connection.id, agentCard });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read agent card");
    }
  }

  async function removeConnection(connectionId: string): Promise<void> {
    setError(undefined);
    await deleteConnection(connectionId);
    dispatch({ type: "connection.deleted", connectionId });
  }

  async function refreshAgentCard(connection: ConnectionMetadata): Promise<void> {
    setError(undefined);
    const agentCard = await fetchAgentCard(connection);
    dispatch({ type: "agent-card.saved", connectionId: connection.id, agentCard });
  }

  function createSession(connectionId: string, firstMessage = "New chat"): Session {
    const now = new Date().toISOString();
    const session: Session = {
      id: crypto.randomUUID(),
      connectionId,
      title: createSessionTitle(firstMessage),
      createdAt: now,
      updatedAt: now,
    };
    dispatch({ type: "session.created", session });
    return session;
  }

  async function sendMessage(text: string): Promise<void> {
    if (!selectedConnection) {
      setError("Select an agent connection first");
      return;
    }

    const session = selectedSession || createSession(selectedConnection.id, text);
    const now = new Date().toISOString();
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      sessionId: session.id,
      role: "user",
      content: text,
      status: "sent",
      createdAt: now,
    };
    const pendingAssistant: ChatMessage = {
      id: crypto.randomUUID(),
      sessionId: session.id,
      role: "assistant",
      content: "",
      status: "pending",
      createdAt: now,
    };

    dispatch({ type: "message.added", message: userMessage });
    dispatch({ type: "message.added", message: pendingAssistant });

    try {
      const assistant = await sendChatMessage({
        connection: selectedConnection,
        sessionId: session.id,
        message: text,
      });
      dispatch({ type: "message.updated", message: { ...assistant, id: pendingAssistant.id } });
    } catch (cause) {
      const failed: ChatMessage = {
        ...pendingAssistant,
        status: "failed",
        content: cause instanceof Error ? cause.message : "A2A request failed",
        error: cause instanceof Error ? cause.message : "A2A request failed",
      };
      dispatch({ type: "message.updated", message: failed });
    }
  }

  return {
    state,
    isReady,
    error,
    selectedConnection,
    selectedSession,
    visibleSessions,
    visibleMessages,
    dispatch,
    saveConnectionAndDiscover,
    removeConnection,
    refreshAgentCard,
    createSession,
    sendMessage,
  };
}
