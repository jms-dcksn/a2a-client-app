import { RefreshCw } from "lucide-react";
import type { ConnectionMetadata } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

interface AgentCardPanelProps {
  connection?: ConnectionMetadata;
  onRefresh: () => void;
}

export function AgentCardPanel({ connection, onRefresh }: AgentCardPanelProps) {
  if (!connection) {
    return <div className="border-b px-6 py-4 text-sm text-muted-foreground">No agent selected</div>;
  }

  const discoveryStatus =
    connection.discoveryStatus ||
    (connection.agentCard ? "available" : "not_checked");
  const discoveryLabel = {
    not_checked: "Not checked",
    available: "Discovered",
    failed: "Discovery failed",
  }[discoveryStatus];

  return (
    <section className="border-b px-6 py-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold text-foreground">
              {connection.agentCard?.name || connection.name}
            </h2>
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
          <p className="mt-1 truncate text-sm text-muted-foreground">{connection.baseUrl}</p>
          {connection.lastCheckedAt ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Last checked {new Date(connection.lastCheckedAt).toLocaleString()}
            </p>
          ) : null}
          {connection.agentCard?.description ? (
            <p className="mt-2 max-w-3xl text-sm text-foreground">{connection.agentCard.description}</p>
          ) : null}
        </div>
        <button
          className="rounded-md border p-2 hover:bg-accent"
          onClick={onRefresh}
          type="button"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Refresh agent card</span>
        </button>
      </div>
    </section>
  );
}
