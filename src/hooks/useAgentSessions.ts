"use client";

import { useMemo } from "react";
import type { Dispatch } from "react";
import type { AgentUIMessage, RemoteContextMap } from "@/lib/agent/types";
import type { ClientAction } from "@/lib/client/state";
import { createSessionTitle } from "@/lib/client/state";
import type { AgentSession, ChatMode, ClientState } from "@/lib/types";

export function extractRemoteContexts(messages: AgentUIMessage[]): RemoteContextMap {
  const contexts: RemoteContextMap = {};
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "data-delegation") {
        continue;
      }
      const data = part.data && typeof part.data === "object"
        ? part.data as Record<string, unknown>
        : {};
      const { connectionId, contextId } = data;
      if (
        typeof connectionId === "string" &&
        connectionId.length <= 200 &&
        typeof contextId === "string" &&
        contextId.length <= 500
      ) {
        contexts[connectionId] = contextId;
      }
    }
  }
  return contexts;
}

export function useAgentSessions(
  state: ClientState,
  dispatch: Dispatch<ClientAction>,
) {
  const sessions = useMemo(
    () => state.agentSessions || [],
    [state.agentSessions],
  );
  const selectedSession = useMemo(
    () => sessions.find((session) => session.id === state.selectedAgentSessionId),
    [sessions, state.selectedAgentSessionId],
  );
  const messages = useMemo(
    () =>
      selectedSession ? state.agentMessages?.[selectedSession.id] || [] : [],
    [selectedSession, state.agentMessages],
  );
  // extractRemoteContexts walks every message and every part, so keep its
  // result stable across renders rather than rebuilding it each time.
  const remoteContexts = useMemo(
    () => extractRemoteContexts(messages),
    [messages],
  );

  function createSession(firstMessage = "New agent chat"): AgentSession {
    const now = new Date().toISOString();
    const session: AgentSession = {
      id: crypto.randomUUID(),
      title: createSessionTitle(firstMessage),
      createdAt: now,
      updatedAt: now,
    };
    dispatch({ type: "agent-session.created", session });
    return session;
  }

  function setMode(mode: ChatMode): void {
    if (mode === "agent" && !selectedSession) {
      if (sessions[0]) {
        dispatch({ type: "agent-session.selected", sessionId: sessions[0].id });
      } else {
        createSession();
      }
    }
    dispatch({ type: "chat-mode.changed", mode });
  }

  function saveMessages(sessionId: string, nextMessages: AgentUIMessage[]): void {
    dispatch({
      type: "agent-messages.saved",
      sessionId,
      messages: nextMessages,
    });
  }

  return {
    mode: state.chatMode || "direct",
    sessions,
    selectedSession,
    messages,
    remoteContexts,
    setMode,
    createSession,
    selectSession: (sessionId: string) =>
      dispatch({ type: "agent-session.selected", sessionId }),
    deleteSession: (sessionId: string) =>
      dispatch({ type: "agent-session.deleted", sessionId }),
    saveMessages,
  };
}
