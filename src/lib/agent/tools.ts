import {
  tool,
  type ToolSet,
  type UIMessageStreamWriter,
} from "ai";
import { z } from "zod";
import { A2AClientError } from "@/lib/a2a/protocol";
import {
  appendRemoteResponseChunk,
  type RemoteResponseAccumulator,
} from "@/lib/a2a/response-text";
import { sendRemoteTask } from "@/lib/server/a2a-remote";
import { createToolName, describeRemoteAgentTool } from "./catalog";
import type {
  AgentUIMessage,
  DelegationEvent,
  DelegationState,
  DiscoveredRemoteAgent,
  RemoteContextMap,
  RemoteAgentResponse,
} from "./types";

function sanitizeError(error: unknown): { code: string; message: string } {
  const code = error instanceof A2AClientError
    ? error.code
    : typeof asRecord(error).code === "string"
      ? String(asRecord(error).code)
      : "DELEGATION_FAILED";
  const rawMessage = error instanceof Error ? error.message : "Remote delegation failed";
  const message = rawMessage
    .replace(/(Authorization:\s*Bearer)\s+\S+/gi, "$1 [redacted]")
    .replace(/Bearer\s+(?=[A-Za-z0-9_-]{12,})\S+/g, "Bearer [redacted]")
    .slice(0, 500);
  return { code, message };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function writeDelegation(
  writer: UIMessageStreamWriter<AgentUIMessage>,
  id: string,
  event: DelegationEvent,
): void {
  writer.write({
    type: "data-delegation",
    id,
    data: event,
  });
}

function writeRemoteResponse(
  writer: UIMessageStreamWriter<AgentUIMessage>,
  response: RemoteAgentResponse,
): void {
  writer.write({
    type: "data-remote-response",
    id: `response-${response.delegationId}`,
    data: response,
  });
}

export function createRemoteAgentTools(options: {
  agents: DiscoveredRemoteAgent[];
  contexts: RemoteContextMap;
  writer: UIMessageStreamWriter<AgentUIMessage>;
  maxDelegations: number;
  signal?: AbortSignal;
}): ToolSet {
  const tools: ToolSet = {};
  const usedNames = new Set<string>();
  let delegationCount = 0;

  for (const agent of options.agents) {
    const name = createToolName(
      agent.connection.id,
      agent.card.name,
      usedNames,
    );
    tools[name] = tool({
      description: describeRemoteAgentTool(agent),
      inputSchema: z.object({
        task: z.string().trim().min(1).max(4_000),
        skillId: z.string().trim().max(160).optional(),
      }),
      execute: async ({ task, skillId }, execution) => {
        if (delegationCount >= options.maxDelegations) {
          return {
            ok: false,
            code: "DELEGATION_LIMIT",
            message: `This turn is limited to ${options.maxDelegations} remote delegations`,
          };
        }
        delegationCount += 1;

        const delegationId = execution.toolCallId;
        let progressStates: DelegationState[] = ["delegated"];
        let rawEvents: unknown[] = [];
        let remoteResponse: RemoteResponseAccumulator = { text: "" };
        const protocol: NonNullable<DelegationEvent["protocol"]> =
          agent.card.capabilities?.streaming === true
          ? "streaming"
          : "unary";
        const common = {
          connectionId: agent.connection.id,
          agentName: agent.card.name,
          delegationId,
          skillId,
          task,
          protocol,
        };
        writeDelegation(options.writer, delegationId, {
          ...common,
          state: "delegated",
          detail: task,
          progressStates,
        });

        let lastResponseText = "";
        let lastResponseState = "";
        try {
          const result = await sendRemoteTask({
            agent,
            task,
            contextId: options.contexts[agent.connection.id],
            signal: options.signal || execution.abortSignal,
            onEvent: (event) => {
              const stateChanged = progressStates.at(-1) !== event.state;
              if (stateChanged) {
                progressStates = [...progressStates, event.state];
              }
              rawEvents = event.rawEvents || rawEvents;
              remoteResponse = appendRemoteResponseChunk(
                remoteResponse,
                event.responseText || "",
                event.responseSource,
                event.responseAppend,
              );
              const responseState = event.state === "completed"
                ? "complete"
                : ["failed", "canceled", "rejected", "interrupted"].includes(event.state)
                  ? "failed"
                  : "streaming";
              // Each write carries the full accumulated text under a stable
              // part id. A status heartbeat that adds no text would otherwise
              // resend the whole string, so only write on an actual change.
              const responseChanged =
                remoteResponse.text !== lastResponseText ||
                responseState !== lastResponseState;
              if (remoteResponse.text && responseChanged) {
                lastResponseText = remoteResponse.text;
                lastResponseState = responseState;
                writeRemoteResponse(options.writer, {
                  delegationId,
                  connectionId: agent.connection.id,
                  agentName: agent.card.name,
                  text: remoteResponse.text,
                  state: responseState,
                });
              }
              if (stateChanged || !event.responseText) {
                writeDelegation(options.writer, delegationId, {
                  ...event,
                  delegationId,
                  skillId,
                  task,
                  progressStates,
                  rawEvents,
                });
              }
            },
          });
          return {
            ok: true,
            agentName: agent.card.name,
            connectionId: agent.connection.id,
            ...result,
          };
        } catch (error) {
          const failure = sanitizeError(error);
          if (progressStates.at(-1) !== "failed") {
            progressStates = [...progressStates, "failed"];
          }
          if (remoteResponse.text) {
            writeRemoteResponse(options.writer, {
              delegationId,
              connectionId: agent.connection.id,
              agentName: agent.card.name,
              text: remoteResponse.text,
              state: "failed",
            });
          }
          writeDelegation(options.writer, delegationId, {
            ...common,
            state: "failed",
            detail: failure.message,
            errorCode: failure.code,
            progressStates,
            rawEvents,
          });
          return {
            ok: false,
            ...failure,
            agentName: agent.card.name,
            connectionId: agent.connection.id,
          };
        }
      },
    });
  }

  return tools;
}
