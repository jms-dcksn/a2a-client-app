"use client";

import { FileJson2, MessageSquarePlus, Plus, Settings, Trash2 } from "lucide-react";
import type { ConnectionMetadata, Session } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

interface SidebarProps {
  connections: ConnectionMetadata[];
  sessions: Session[];
  selectedConnectionId?: string;
  selectedSessionId?: string;
  onSelectConnection: (connectionId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onNewConnection: () => void;
  onViewAgentCard: (connection: ConnectionMetadata) => void;
  onEditConnection: (connection: ConnectionMetadata) => void;
  onDeleteConnection: (connectionId: string) => void;
  onNewSession: () => void;
}

export function Sidebar(props: SidebarProps) {
  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-b border-slate-200 bg-white md:w-80 md:border-b-0 md:border-r">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div>
          <h1 className="text-base font-semibold text-slate-950">A2A Client</h1>
          <p className="text-xs text-slate-500">Vercel proxy mode</p>
        </div>
        <button className="rounded-md p-2 hover:bg-slate-100" onClick={props.onNewConnection} type="button">
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Add connection</span>
        </button>
      </div>
      <div className="space-y-2 p-3">
        {props.connections.map((connection) => {
          const discoveryStatus =
            connection.discoveryStatus ||
            (connection.agentCard ? "available" : "not_checked");
          const discoveryLabel = {
            not_checked: "Not checked",
            available: "Discovered",
            failed: "Discovery failed",
          }[discoveryStatus];

          return (
          <div
            className={`rounded-lg border p-3 ${
              props.selectedConnectionId === connection.id ? "border-slate-900" : "border-slate-200"
            }`}
            key={connection.id}
          >
            <button
              className="block w-full text-left"
              onClick={() => props.onSelectConnection(connection.id)}
              type="button"
            >
              <div className="truncate text-sm font-medium text-slate-950">{connection.name}</div>
              <div className="truncate text-xs text-slate-500">{connection.baseUrl}</div>
            </button>
            <div className="mt-3 flex items-start justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                <StatusBadge tone={connection.hasToken ? "success" : "warning"}>
                  {connection.hasToken ? "Token saved" : "Token needed"}
                </StatusBadge>
                <StatusBadge
                  tone={
                    discoveryStatus === "available"
                      ? "success"
                      : discoveryStatus === "failed"
                        ? "warning"
                        : "neutral"
                  }
                >
                  {discoveryLabel}
                </StatusBadge>
              </div>
              <div className="flex gap-1">
                <button
                  className="rounded-md p-1.5 hover:bg-slate-100"
                  onClick={() => props.onViewAgentCard(connection)}
                  type="button"
                >
                  <FileJson2 className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">View agent card for {connection.name}</span>
                </button>
                <button
                  className="rounded-md p-1.5 hover:bg-slate-100"
                  onClick={() => props.onEditConnection(connection)}
                  type="button"
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">Edit connection</span>
                </button>
                <button
                  className="rounded-md p-1.5 hover:bg-slate-100"
                  onClick={() => props.onDeleteConnection(connection.id)}
                  type="button"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">Delete connection</span>
                </button>
              </div>
            </div>
            {connection.lastCheckedAt ? (
              <div className="mt-2 text-xs text-slate-500">
                Last checked {new Date(connection.lastCheckedAt).toLocaleString()}
              </div>
            ) : null}
          </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-y border-slate-200 px-4 py-2">
        <span className="text-xs font-medium uppercase text-slate-500">Sessions</span>
        <button className="rounded-md p-2 hover:bg-slate-100" onClick={props.onNewSession} type="button">
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">New session</span>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {props.sessions.map((session) => (
          <button
            className={`mb-2 block w-full truncate rounded-md px-3 py-2 text-left text-sm ${
              props.selectedSessionId === session.id ? "bg-slate-950 text-white" : "hover:bg-slate-100"
            }`}
            key={session.id}
            onClick={() => props.onSelectSession(session.id)}
            type="button"
          >
            {session.title}
          </button>
        ))}
      </div>
    </aside>
  );
}
