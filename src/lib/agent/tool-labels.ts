import type { ConnectionMetadata } from "@/lib/types";
import { createToolName } from "./catalog";

/**
 * The orchestrator exposes each remote agent as a tool named
 * `delegate_<slug>_<hash>` (see `createToolName`). The UI should show the
 * agent's display name instead, so build the same mapping on the client.
 *
 * `createToolName` is reused rather than reimplemented so the two cannot drift.
 */
export function buildToolLabels(
  connections: ConnectionMetadata[],
): Record<string, string> {
  const usedNames = new Set<string>();
  const labels: Record<string, string> = {};

  for (const connection of connections) {
    const cardName = connection.agentCard?.name;

    if (!cardName) {
      continue;
    }

    labels[createToolName(connection.id, cardName, usedNames)] = cardName;
  }

  return labels;
}

/**
 * Falls back to prettifying the slug embedded in the tool name when no
 * connection matches, so a stale or renamed agent still reads sensibly.
 */
export function toolLabel(
  toolName: string,
  labels: Record<string, string>,
): string {
  const known = labels[toolName];

  if (known) {
    return known;
  }

  const slug = toolName
    .replace(/^delegate_/, "")
    .replace(/_[a-z0-9]{1,8}(_\d+)?$/, "");

  if (!slug) {
    return toolName;
  }

  return slug
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
