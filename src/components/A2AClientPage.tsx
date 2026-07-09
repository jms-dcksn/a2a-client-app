"use client";

import { useState } from "react";
import { useA2AClient } from "@/hooks/useA2AClient";
import type { ConnectionMetadata } from "@/lib/types";
import { AgentCardPanel } from "./AgentCardPanel";
import { ChatPane } from "./ChatPane";
import { ConnectionModal } from "./ConnectionModal";
import { Sidebar } from "./Sidebar";

export function A2AClientPage() {
  const client = useA2AClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<ConnectionMetadata | undefined>();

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
        selectedConnectionId={client.state.selectedConnectionId}
        selectedSessionId={client.state.selectedSessionId}
        sessions={client.visibleSessions}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <AgentCardPanel
          connection={client.selectedConnection}
          onRefresh={() => {
            if (client.selectedConnection) {
              void client.refreshAgentCard(client.selectedConnection);
            }
          }}
        />
        {client.error ? (
          <div className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-900">
            {client.error}
          </div>
        ) : null}
        <ChatPane
          disabled={!client.selectedConnection}
          messages={client.visibleMessages}
          onSend={client.sendMessage}
        />
      </div>
      <ConnectionModal
        connection={editingConnection}
        key={`${editingConnection?.id ?? "new"}:${modalOpen ? "open" : "closed"}`}
        onClose={() => setModalOpen(false)}
        onSave={client.saveConnectionAndDiscover}
        open={modalOpen}
      />
    </main>
  );
}
