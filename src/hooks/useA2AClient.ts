"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ApiClientError,
  deleteConnection,
  fetchAgentCard,
  fetchAppConfig,
  saveConnection,
  sendChatMessage,
} from "@/lib/client/api";
import { clientReducer, createSessionTitle } from "@/lib/client/state";
import { loadClientState, saveClientState } from "@/lib/local-store";
import type {
  AgentCardDiscoveryResult,
  AgentCardSummary,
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
  chatMode: "direct",
  agentSessions: [],
  agentMessages: {},
};

function findLatestContextId(
  messages: ChatMessage[],
  sessionId: string,
): string | undefined {
  return messages
    .filter((message) => message.sessionId === sessionId && message.a2aContextId)
    .at(-1)?.a2aContextId;
}

function findRetryUserMessage(
  messages: ChatMessage[],
  failedMessageId: string,
): ChatMessage | undefined {
  const failedIndex = messages.findIndex((message) => message.id === failedMessageId);
  if (failedIndex < 0) {
    return undefined;
  }

  const failed = messages[failedIndex];
  return messages
    .slice(0, failedIndex)
    .reverse()
    .find(
      (message) =>
        message.sessionId === failed.sessionId && message.role === "user",
    );
}

export interface ClientPageError {
  code?: string;
  message: string;
  connectionId?: string;
}

function toPageError(cause: unknown, connectionId?: string): ClientPageError {
  return {
    code: cause instanceof ApiClientError ? cause.code : undefined,
    message: cause instanceof Error ? cause.message : "Request failed",
    connectionId,
  };
}

export function useA2AClient() {
  const [state, dispatch] = useReducer(clientReducer, INITIAL_STATE);
  const [error, setError] = useState<ClientPageError | undefined>();
  const [isReady, markReady] = useReducer(() => true, false);
  const hasSkippedInitialSaveRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function hydrate(): Promise<void> {
      try {
        const config = await fetchAppConfig();
        if (!cancelled) {
          dispatch({
            type: "state.loaded",
            state: loadClientState(window.localStorage, config.defaultConnection),
          });
        }
      } catch (cause) {
        if (!cancelled) {
          dispatch({ type: "state.loaded", state: loadClientState(window.localStorage) });
          setError({
            message:
              cause instanceof Error ? cause.message : "Could not load app configuration",
          });
        }
      } finally {
        if (!cancelled) {
          markReady();
        }
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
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

    let connection: ConnectionMetadata;
    try {
      connection = await saveConnection(input);
    } catch (cause) {
      setError(toPageError(cause, input.id));
      throw cause;
    }

    dispatch({ type: "connection.saved", connection });
    try {
      const checkedAt = new Date().toISOString();
      const { agentCard, rawAgentCard } = await fetchAgentCard(connection);
      dispatch({
        type: "agent-card.saved",
        connectionId: connection.id,
        agentCard,
        rawAgentCard,
        checkedAt,
      });
    } catch (cause) {
      dispatch({
        type: "agent-card.failed",
        connectionId: connection.id,
        checkedAt: new Date().toISOString(),
      });
      setError(toPageError(cause, connection.id));
    }
  }

  async function removeConnection(connectionId: string): Promise<void> {
    setError(undefined);
    try {
      await deleteConnection(connectionId);
      dispatch({ type: "connection.deleted", connectionId });
    } catch (cause) {
      setError(toPageError(cause, connectionId));
    }
  }

  async function refreshAgentCard(
    connection: ConnectionMetadata,
  ): Promise<AgentCardDiscoveryResult> {
    setError(undefined);
    try {
      const checkedAt = new Date().toISOString();
      const discovery = await fetchAgentCard(connection);
      const { agentCard, rawAgentCard } = discovery;
      dispatch({
        type: "agent-card.saved",
        connectionId: connection.id,
        agentCard,
        rawAgentCard,
        checkedAt,
      });
      return discovery;
    } catch (cause) {
      dispatch({
        type: "agent-card.failed",
        connectionId: connection.id,
        checkedAt: new Date().toISOString(),
      });
      setError(toPageError(cause, connection.id));
      throw cause;
    }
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
    setError(undefined);

    if (!selectedConnection) {
      setError({ message: "Select an agent connection first" });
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
      const contextId = findLatestContextId(state.messages, session.id);
      const assistant = await sendChatMessage({
        connection: selectedConnection,
        sessionId: session.id,
        message: text,
        contextId,
      });
      dispatch({ type: "message.updated", message: { ...assistant, id: pendingAssistant.id } });
      setError(undefined);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "A2A request failed";
      const failed: ChatMessage = {
        ...pendingAssistant,
        status: "failed",
        content: message,
        error: message,
        errorCode: cause instanceof ApiClientError ? cause.code : undefined,
      };
      dispatch({ type: "message.updated", message: failed });
    }
  }

  async function retryMessage(failedMessageId: string): Promise<void> {
    setError(undefined);
    const failedIndex = state.messages.findIndex(
      (message) => message.id === failedMessageId && message.status === "failed",
    );
    const failed = state.messages[failedIndex];
    const userMessage = findRetryUserMessage(state.messages, failedMessageId);
    const session = state.sessions.find((item) => item.id === failed?.sessionId);
    const connection = state.connections.find(
      (item) => item.id === session?.connectionId,
    );

    if (!failed || !userMessage || !session || !connection) {
      setError({ message: "Could not retry this message" });
      return;
    }

    dispatch({
      type: "message.updated",
      message: {
        ...failed,
        content: "",
        status: "pending",
        error: undefined,
        errorCode: undefined,
      },
    });

    try {
      const assistant = await sendChatMessage({
        connection,
        sessionId: session.id,
        message: userMessage.content,
        contextId: findLatestContextId(
          state.messages.slice(0, failedIndex),
          session.id,
        ),
      });
      dispatch({
        type: "message.updated",
        message: { ...assistant, id: failed.id },
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "A2A request failed";
      dispatch({
        type: "message.updated",
        message: {
          ...failed,
          content: message,
          status: "failed",
          error: message,
          errorCode: cause instanceof ApiClientError ? cause.code : undefined,
        },
      });
    }
  }

  async function testConnection(input: ConnectionInput): Promise<AgentCardSummary> {
    const now = new Date().toISOString();
    return (
      await fetchAgentCard({
        id: input.id || crypto.randomUUID(),
        name: input.name.trim(),
        baseUrl: input.baseUrl.trim(),
        authMode: input.authMode,
        hasToken: Boolean(input.bearerToken),
        createdAt: now,
        updatedAt: now,
        discoveryStatus: "not_checked",
      })
    ).agentCard;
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
    retryMessage,
    testConnection,
  };
}
