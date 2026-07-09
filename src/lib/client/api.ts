import type {
  AgentCardSummary,
  ChatMessage,
  ChatRequestInput,
  ConnectionInput,
  ConnectionMetadata,
} from "@/lib/types";

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) {
    const message = body?.error?.message || `Request failed with HTTP ${response.status}`;
    throw new Error(message);
  }
  return body as T;
}

export async function saveConnection(input: ConnectionInput): Promise<ConnectionMetadata> {
  const body = await readJson<{ connection: ConnectionMetadata }>(
    await fetch("/api/connections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
  return body.connection;
}

export async function deleteConnection(connectionId: string): Promise<void> {
  const response = await fetch(`/api/connections/${encodeURIComponent(connectionId)}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error(`Could not delete connection: HTTP ${response.status}`);
  }
}

export async function fetchAgentCard(connection: ConnectionMetadata): Promise<AgentCardSummary> {
  const body = await readJson<{ agentCard: AgentCardSummary }>(
    await fetch("/api/agent-card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connection }),
    }),
  );
  return body.agentCard;
}

export async function sendChatMessage(input: ChatRequestInput): Promise<ChatMessage> {
  const body = await readJson<{ message: ChatMessage }>(
    await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
  return body.message;
}
