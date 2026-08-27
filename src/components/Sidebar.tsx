"use client";

import { FileJson2, MessageSquarePlus, Plus, Settings, Trash2 } from "lucide-react";
import type { AgentSession, ChatMode, ConnectionMetadata, Session } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";
import { ThemeToggle } from "./ThemeToggle";

interface SidebarProps {
  connections: ConnectionMetadata[];
  sessions: Session[];
  agentSessions: AgentSession[];
  mode: ChatMode;
  eligibleAgentCount: number;
  selectedConnectionId?: string;
  selectedSessionId?: string;
  selectedAgentSessionId?: string;
  onSelectConnection: (connectionId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onNewConnection: () => void;
  onViewAgentCard: (connection: ConnectionMetadata) => void;
  onEditConnection: (connection: ConnectionMetadata) => void;
  onDeleteConnection: (connectionId: string) => void;
  onNewSession: () => void;
  onModeChange: (mode: ChatMode) => void;
  onNewAgentSession: () => void;
  onSelectAgentSession: (sessionId: string) => void;
}

export function Sidebar(props: SidebarProps) {
  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-b bg-card md:w-80 md:border-b-0 md:border-r">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h1 className="text-base font-semibold text-foreground">A2A Client</h1>
          <p className="text-xs text-muted-foreground">Vercel proxy mode</p>
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <button className="rounded-md p-2 hover:bg-accent" onClick={props.onNewConnection} type="button">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Add connection</span>
          </button>
        </div>
      </div>
      <div className="border-b p-3">
        <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2">
          <div>
            <div className="text-sm font-medium text-foreground">Front-end agent</div>
            <div className="text-xs text-muted-foreground">
              {props.eligibleAgentCount} remote {props.eligibleAgentCount === 1 ? "agent" : "agents"} eligible
            </div>
          </div>
          <button
            aria-checked={props.mode === "agent"}
            aria-label="Agent mode"
            className={`relative h-6 w-11 rounded-full transition-colors ${
              props.mode === "agent" ? "bg-violet-600" : "bg-input"
            }`}
            onClick={() => props.onModeChange(props.mode === "agent" ? "direct" : "agent")}
            role="switch"
            type="button"
          >
            <span
              aria-hidden="true"
              className={`absolute top-1 h-4 w-4 rounded-full bg-card transition-transform ${
                props.mode === "agent" ? "left-6" : "left-1"
              }`}
            />
          </button>
        </div>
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
              props.selectedConnectionId === connection.id ? "border-primary" : ""
            }`}
            key={connection.id}
          >
            <button
              className="block w-full text-left"
              onClick={() => props.onSelectConnection(connection.id)}
              type="button"
            >
              <div className="truncate text-sm font-medium text-foreground">{connection.name}</div>
              <div className="truncate text-xs text-muted-foreground">{connection.baseUrl}</div>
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
                  className="rounded-md p-1.5 hover:bg-accent"
                  onClick={() => props.onViewAgentCard(connection)}
                  type="button"
                >
                  <FileJson2 className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">View agent card for {connection.name}</span>
                </button>
                <button
                  className="rounded-md p-1.5 hover:bg-accent"
                  onClick={() => props.onEditConnection(connection)}
                  type="button"
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">Edit connection</span>
                </button>
                <button
                  className="rounded-md p-1.5 hover:bg-accent"
                  onClick={() => props.onDeleteConnection(connection.id)}
                  type="button"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">Delete connection</span>
                </button>
              </div>
            </div>
            {connection.lastCheckedAt ? (
              <div className="mt-2 text-xs text-muted-foreground">
                Last checked {new Date(connection.lastCheckedAt).toLocaleString()}
              </div>
            ) : null}
          </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-y px-4 py-2">
        <span className="text-xs font-medium uppercase text-muted-foreground">
          {props.mode === "agent" ? "Agent chats" : "Sessions"}
        </span>
        <button
          className="rounded-md p-2 hover:bg-accent"
          onClick={props.mode === "agent" ? props.onNewAgentSession : props.onNewSession}
          type="button"
        >
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">{props.mode === "agent" ? "New agent chat" : "New session"}</span>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {props.mode === "agent" ? props.agentSessions.map((session) => (
          <button
            className={`mb-2 block w-full truncate rounded-md px-3 py-2 text-left text-sm ${
              props.selectedAgentSessionId === session.id ? "bg-violet-700 text-primary-foreground" : "hover:bg-accent"
            }`}
            key={session.id}
            onClick={() => props.onSelectAgentSession(session.id)}
            type="button"
          >
            {session.title}
          </button>
        )) : props.sessions.map((session) => (
          <button
            className={`mb-2 block w-full truncate rounded-md px-3 py-2 text-left text-sm ${
              props.selectedSessionId === session.id ? "bg-primary text-primary-foreground" : "hover:bg-accent"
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
