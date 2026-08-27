"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type {
  AgentCardDiscoveryResult,
  ConnectionMetadata,
  DiscoveryStatus,
} from "@/lib/types";

interface AgentCardModalProps {
  connection?: ConnectionMetadata;
  open: boolean;
  onClose: () => void;
  onRefresh: (
    connection: ConnectionMetadata,
  ) => Promise<AgentCardDiscoveryResult>;
}

const discoveryLabels: Record<DiscoveryStatus, string> = {
  not_checked: "Not checked",
  available: "Discovered",
  failed: "Discovery failed",
};

type AgentCardModalContentProps = Omit<
  AgentCardModalProps,
  "connection" | "open"
> & {
  connection: ConnectionMetadata;
};

function AgentCardModalContent({
  connection,
  onClose,
  onRefresh,
}: AgentCardModalContentProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [isRefreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | undefined>();

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  const card = connection.agentCard;
  const discoveryStatus =
    connection.discoveryStatus || (card ? "available" : "not_checked");

  async function refresh(): Promise<void> {
    setRefreshing(true);
    setRefreshError(undefined);

    try {
      await onRefresh(connection);
    } catch (cause) {
      setRefreshError(
        cause instanceof Error ? cause.message : "Agent card discovery failed",
      );
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-primary/30 px-4">
      <section
        aria-labelledby="agent-card-modal-title"
        aria-modal="true"
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border bg-card shadow-xl"
        role="dialog"
      >
        <header className="flex items-center justify-between gap-4 border-b px-5 py-4">
          <h2
            className="text-base font-semibold text-foreground"
            id="agent-card-modal-title"
          >
            Agent card: {card?.name || connection.name}
          </h2>
          <button
            aria-label="Close"
            className="rounded-md p-2 text-muted-foreground hover:bg-accent"
            onClick={onClose}
            ref={closeButtonRef}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-5 p-5">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-medium text-foreground">Discovery status</dt>
              <dd className="mt-1 text-foreground">
                {discoveryLabels[discoveryStatus]}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-foreground">Base URL</dt>
              <dd className="mt-1 break-all text-foreground">
                {connection.baseUrl}
              </dd>
            </div>
            {connection.lastCheckedAt ? (
              <div>
                <dt className="font-medium text-foreground">Last checked</dt>
                <dd className="mt-1 text-foreground">
                  {new Date(connection.lastCheckedAt).toLocaleString()}
                </dd>
              </div>
            ) : null}
          </dl>

          {card ? (
            <>
              <section aria-labelledby="agent-card-summary-title">
                <h3
                  className="text-sm font-semibold text-foreground"
                  id="agent-card-summary-title"
                >
                  Summary
                </h3>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-medium text-foreground">Name</dt>
                    <dd className="mt-1 text-foreground">{card.name}</dd>
                  </div>
                  {card.providerName ? (
                    <div>
                      <dt className="font-medium text-foreground">Provider</dt>
                      <dd className="mt-1 text-foreground">{card.providerName}</dd>
                    </div>
                  ) : null}
                  {card.version ? (
                    <div>
                      <dt className="font-medium text-foreground">Version</dt>
                      <dd className="mt-1 text-foreground">{card.version}</dd>
                    </div>
                  ) : null}
                  {card.jsonRpcUrl ? (
                    <div>
                      <dt className="font-medium text-foreground">JSON-RPC URL</dt>
                      <dd className="mt-1 break-all text-foreground">
                        {card.jsonRpcUrl}
                      </dd>
                    </div>
                  ) : null}
                  {card.httpJsonUrl ? (
                    <div>
                      <dt className="font-medium text-foreground">HTTP+JSON URL</dt>
                      <dd className="mt-1 break-all text-foreground">
                        {card.httpJsonUrl}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                {card.description ? (
                  <p className="mt-3 text-sm text-foreground">{card.description}</p>
                ) : null}
              </section>

              <section aria-labelledby="agent-card-skills-title">
                <h3
                  className="text-sm font-semibold text-foreground"
                  id="agent-card-skills-title"
                >
                  Skills
                </h3>
                {card.skills.length > 0 ? (
                  <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                    {card.skills.map((skill) => (
                      <li
                        className="rounded-md border p-3"
                        key={skill.id}
                      >
                        <p className="text-sm font-medium text-foreground">
                          {skill.name}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          <span className="font-medium">Identifier</span>{" "}
                          <span className="font-mono">{skill.id}</span>
                        </p>
                        {skill.description ? (
                          <p className="mt-1 text-sm text-muted-foreground">
                            {skill.description}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    No skills are listed for this agent.
                  </p>
                )}
              </section>

              <button
                className="rounded-md border px-3 py-2 text-sm disabled:opacity-60"
                disabled={isRefreshing}
                onClick={() => void refresh()}
                type="button"
              >
                {isRefreshing ? "Refreshing..." : "Refresh agent card"}
              </button>
            </>
          ) : (
            <section className="space-y-3">
              <p className="text-sm text-foreground">
                No agent card has been discovered for this connection.
              </p>
              <button
                className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
                disabled={isRefreshing}
                onClick={() => void refresh()}
                type="button"
              >
                {isRefreshing ? "Fetching..." : "Fetch agent card"}
              </button>
            </section>
          )}

          {refreshError ? (
            <p className="text-sm text-destructive" role="alert">
              {refreshError}
            </p>
          ) : null}

          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium text-foreground">
              Raw JSON
            </summary>
            {connection.rawAgentCard ? (
              <pre className="mt-3 whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3 text-xs text-foreground">
                {JSON.stringify(connection.rawAgentCard, null, 2)}
              </pre>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Refresh to capture the raw agent card.
              </p>
            )}
          </details>
        </div>
      </section>
    </div>
  );
}

export function AgentCardModal({
  connection,
  open,
  onClose,
  onRefresh,
}: AgentCardModalProps) {
  if (!open || !connection) {
    return null;
  }

  return (
    <AgentCardModalContent
      connection={connection}
      key={connection.id}
      onClose={onClose}
      onRefresh={onRefresh}
    />
  );
}
