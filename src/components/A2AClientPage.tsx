"use client";

import { useMemo, useState } from "react";
import { useA2AClient } from "@/hooks/useA2AClient";
import { useAgentSessions } from "@/hooks/useAgentSessions";
import type { ConnectionMetadata } from "@/lib/types";
import { AgentChatPane } from "./AgentChatPane";
import { AgentCardModal } from "./AgentCardModal";
import { AgentCardPanel } from "./AgentCardPanel";
import { ChatPane } from "./ChatPane";
import { ConnectionModal } from "./ConnectionModal";
import { Sidebar } from "./Sidebar";

export function A2AClientPage() {
  const client = useA2AClient();
  const agentChats = useAgentSessions(client.state, client.dispatch);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<ConnectionMetadata | undefined>();
  const [viewingAgentCardConnectionId, setViewingAgentCardConnectionId] = useState<string>();

  function openNewConnection() {
    setEditingConnection(undefined);
    setModalOpen(true);
  }

  function openEditConnection(connection: ConnectionMetadata) {
    setEditingConnection(connection);
    setModalOpen(true);
  }

  function newSession() {
    if (client.selectedConnection) {
      client.createSession(client.selectedConnection.id);
    }
  }

  const errorConnection = client.error?.connectionId
    ? client.state.connections.find(
        (connection) => connection.id === client.error?.connectionId,
      )
    : undefined;
  const viewingAgentCardConnection = client.state.connections.find(
    (connection) => connection.id === viewingAgentCardConnectionId,
  );
  // Memoized: this array is passed to AgentChatPane, which sends it as the
  // request body. A fresh identity on every render churns downstream work.
  const eligibleConnections = useMemo(
    () =>
      client.state.connections.filter((connection) => {
        const discoveryStatus = connection.discoveryStatus ||
          (connection.agentCard ? "available" : "not_checked");
        return discoveryStatus === "available" && Boolean(connection.agentCard);
      }),
    [client.state.connections],
  );

  return (
    <main className="flex min-h-screen flex-col bg-muted/40 text-foreground md:h-screen md:flex-row">
      <Sidebar
        connections={client.state.connections}
        agentSessions={agentChats.sessions}
        eligibleAgentCount={eligibleConnections.length}
        mode={agentChats.mode}
        onDeleteConnection={(connectionId) => {
          void client.removeConnection(connectionId);
        }}
        onEditConnection={openEditConnection}
        onNewConnection={openNewConnection}
        onNewSession={newSession}
        onModeChange={agentChats.setMode}
        onNewAgentSession={() => agentChats.createSession()}
        onSelectAgentSession={agentChats.selectSession}
        onSelectConnection={(connectionId) => client.dispatch({ type: "connection.selected", connectionId })}
        onSelectSession={(sessionId) => client.dispatch({ type: "session.selected", sessionId })}
        onViewAgentCard={(connection) => setViewingAgentCardConnectionId(connection.id)}
        selectedConnectionId={client.state.selectedConnectionId}
        selectedSessionId={client.state.selectedSessionId}
        selectedAgentSessionId={client.state.selectedAgentSessionId}
        sessions={client.visibleSessions}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {agentChats.mode === "direct" ? (
          <AgentCardPanel
            connection={client.selectedConnection}
            onRefresh={() => {
              if (client.selectedConnection) {
                void client.refreshAgentCard(client.selectedConnection).catch(() => undefined);
              }
            }}
          />
        ) : null}
        {client.error ? (
          <div className="flex items-center gap-3 border-b border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-6 py-2 text-sm text-amber-900 dark:text-amber-200">
            <span>{client.error.message}</span>
            {errorConnection ? (
              <button
                aria-label="Edit affected connection"
                className="rounded-md border border-amber-300 px-2 py-1 text-xs font-medium"
                onClick={() => openEditConnection(errorConnection)}
                type="button"
              >
                Edit connection
              </button>
            ) : null}
          </div>
        ) : null}
        {agentChats.mode === "agent" ? (
          agentChats.selectedSession ? (
            <AgentChatPane
              connections={eligibleConnections}
              eligibleCount={eligibleConnections.length}
              initialMessages={agentChats.messages}
              key={agentChats.selectedSession.id}
              onEditConnection={(connectionId) => {
                const connection = client.state.connections.find((item) => item.id === connectionId);
                if (connection) {
                  openEditConnection(connection);
                }
              }}
              onMessagesChange={agentChats.saveMessages}
              remoteContexts={agentChats.remoteContexts}
              sessionId={agentChats.selectedSession.id}
            />
          ) : (
            <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
              Starting agent chat…
            </div>
          )
        ) : (
          <ChatPane
            disabled={!client.selectedConnection}
            messages={client.visibleMessages}
            onEditConnection={() => {
              if (client.selectedConnection) {
                openEditConnection(client.selectedConnection);
              }
            }}
            onRetry={client.retryMessage}
            onSend={client.sendMessage}
          />
        )}
      </div>
      <ConnectionModal
        connection={editingConnection}
        onClose={() => setModalOpen(false)}
        onSave={client.saveConnectionAndDiscover}
        onTest={client.testConnection}
        open={modalOpen}
      />
      <AgentCardModal
        connection={viewingAgentCardConnection}
        onClose={() => setViewingAgentCardConnectionId(undefined)}
        onRefresh={client.refreshAgentCard}
        open={Boolean(viewingAgentCardConnection)}
      />
    </main>
  );
}
