import type {
  AgentCardSummary,
  ChatMessage,
  ChatRequestInput,
  ConnectionInput,
  ConnectionMetadata,
} from "@/lib/types";

export interface AppConfig {
  defaultConnection: ConnectionMetadata;
}

export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) {
    throw new ApiClientError(
      body?.error?.code || "HTTP_ERROR",
      body?.error?.message || `Request failed with HTTP ${response.status}`,
      response.status,
    );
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

export async function fetchAppConfig(): Promise<AppConfig> {
  return readJson<AppConfig>(
    await fetch("/api/config", {
      method: "GET",
      cache: "no-store",
    }),
  );
}

export async function deleteConnection(connectionId: string): Promise<void> {
  const response = await fetch(`/api/connections/${encodeURIComponent(connectionId)}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    await readJson<unknown>(response);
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
