import type { UIMessage } from "ai";
import type {
  A2AJsonRpcEndpoint,
  AgentCardSummary,
  ConnectionMetadata,
} from "@/lib/types";

export type DelegationState =
  | "discovery_failed"
  | "delegated"
  | "waiting"
  | "submitted"
  | "working"
  | "artifact"
  | "completed"
  | "failed"
  | "canceled"
  | "rejected"
  | "interrupted";

export interface DelegationEvent {
  connectionId: string;
  agentName: string;
  delegationId: string;
  state: DelegationState;
  detail?: string;
  /** The instruction the orchestrator sent to the remote agent. */
  task?: string;
  taskId?: string;
  contextId?: string;
  skillId?: string;
  remoteText?: string;
  responseText?: string;
  responseAppend?: boolean;
  responseSource?: "status" | "artifact" | "message";
  protocol?: "streaming" | "unary";
  errorCode?: string;
  progressStates?: DelegationState[];
  rawEvents?: unknown[];
}

export interface RemoteAgentResponse {
  delegationId: string;
  connectionId: string;
  agentName: string;
  text: string;
  state: "streaming" | "complete" | "failed";
}

export interface AgentDataParts extends Record<string, unknown> {
  delegation: DelegationEvent;
  "remote-response": RemoteAgentResponse;
}

export type AgentUIMessage = UIMessage<unknown, AgentDataParts>;

export type RemoteContextMap = Record<string, string>;

export interface AgentChatRequest {
  sessionId: string;
  messages: AgentUIMessage[];
  connections: ConnectionMetadata[];
  remoteContexts?: RemoteContextMap;
}

export interface DiscoveredRemoteAgent {
  connection: ConnectionMetadata;
  card: AgentCardSummary;
  jsonRpcEndpoint: A2AJsonRpcEndpoint;
  bearerToken?: string;
}

export interface RemoteAgentResult {
  text: string;
  taskId?: string;
  contextId?: string;
  terminalState: "completed" | "failed" | "canceled" | "rejected";
  protocol: "streaming" | "unary";
}
