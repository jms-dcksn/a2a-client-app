"use client";

import { useState } from "react";
import { useA2AClient } from "@/hooks/useA2AClient";
import type { ConnectionMetadata } from "@/lib/types";
import { AgentCardModal } from "./AgentCardModal";
import { AgentCardPanel } from "./AgentCardPanel";
import { ChatPane } from "./ChatPane";
import { ConnectionModal } from "./ConnectionModal";
import { Sidebar } from "./Sidebar";

export function A2AClientPage() {
  const client = useA2AClient();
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

  return (
    <main className="flex min-h-screen flex-col bg-slate-50 text-slate-950 md:h-screen md:flex-row">
      <Sidebar
        connections={client.state.connections}
        onDeleteConnection={(connectionId) => {
          void client.removeConnection(connectionId);
        }}
        onEditConnection={openEditConnection}
        onNewConnection={openNewConnection}
        onNewSession={newSession}
        onSelectConnection={(connectionId) => client.dispatch({ type: "connection.selected", connectionId })}
        onSelectSession={(sessionId) => client.dispatch({ type: "session.selected", sessionId })}
        onViewAgentCard={(connection) => setViewingAgentCardConnectionId(connection.id)}
        selectedConnectionId={client.state.selectedConnectionId}
        selectedSessionId={client.state.selectedSessionId}
        sessions={client.visibleSessions}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <AgentCardPanel
          connection={client.selectedConnection}
          onRefresh={() => {
            if (client.selectedConnection) {
              void client.refreshAgentCard(client.selectedConnection).catch(() => undefined);
            }
          }}
        />
        {client.error ? (
          <div className="flex items-center gap-3 border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-900">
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
