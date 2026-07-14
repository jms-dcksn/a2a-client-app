export type AuthMode = "none" | "bearer";

export type MessageRole = "user" | "assistant" | "system";

export type MessageStatus = "pending" | "sent" | "failed";

export type DiscoveryStatus = "not_checked" | "available" | "failed";

export interface AgentSkillSummary {
  id: string;
  name: string;
  description?: string;
}

export type A2AProtocolVersion = "0.3" | "1.0";

export interface A2AJsonRpcEndpoint {
  url: string;
  protocolVersion: A2AProtocolVersion;
}

export interface AgentCardSummary {
  name: string;
  description?: string;
  providerName?: string;
  version?: string;
  skills: AgentSkillSummary[];
  capabilities?: {
    streaming: boolean;
  };
  jsonRpcUrl?: string;
  jsonRpcProtocolVersion?: A2AProtocolVersion;
  httpJsonUrl?: string;
}

export type RawAgentCard = Record<string, unknown>;

export interface AgentCardDiscoveryResult {
  agentCard: AgentCardSummary;
  rawAgentCard: RawAgentCard;
}

export interface ConnectionMetadata {
  id: string;
  name: string;
  baseUrl: string;
  authMode: AuthMode;
  hasToken: boolean;
  sendBearerTokenOnDiscovery: boolean;
  createdAt: string;
  updatedAt: string;
  agentCard?: AgentCardSummary;
  rawAgentCard?: RawAgentCard;
  discoveryStatus?: DiscoveryStatus;
  lastCheckedAt?: string;
}

export interface Session {
  id: string;
  connectionId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export type ChatMode = "direct" | "agent";

export interface AgentSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  createdAt: string;
  a2aTaskId?: string;
  a2aContextId?: string;
  error?: string;
  errorCode?: string;
}

export interface ClientState {
  connections: ConnectionMetadata[];
  sessions: Session[];
  messages: ChatMessage[];
  selectedConnectionId?: string;
  selectedSessionId?: string;
  chatMode?: ChatMode;
  agentSessions?: AgentSession[];
  agentMessages?: Record<string, import("@/lib/agent/types").AgentUIMessage[]>;
  selectedAgentSessionId?: string;
}

export interface ConnectionInput {
  id?: string;
  name: string;
  baseUrl: string;
  authMode: AuthMode;
  bearerToken?: string;
  sendBearerTokenOnDiscovery: boolean;
}

export interface ChatRequestInput {
  connection: ConnectionMetadata;
  sessionId: string;
  message: string;
  contextId?: string;
}
