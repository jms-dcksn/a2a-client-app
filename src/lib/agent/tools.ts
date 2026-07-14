import {
  tool,
  type ToolSet,
  type UIMessageStreamWriter,
} from "ai";
import { z } from "zod";
import { A2AClientError } from "@/lib/a2a/protocol";
import { appendRemoteResponseText } from "@/lib/a2a/response-text";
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
        let responseText = "";
        let responseSource: DelegationEvent["responseSource"];
        const protocol: NonNullable<DelegationEvent["protocol"]> =
          agent.card.capabilities?.streaming === true
          ? "streaming"
          : "unary";
        const common = {
          connectionId: agent.connection.id,
          agentName: agent.card.name,
          delegationId,
          skillId,
          protocol,
        };
        writeDelegation(options.writer, delegationId, {
          ...common,
          state: "delegated",
          detail: task,
          progressStates,
        });

        try {
          const result = await sendRemoteTask({
            agent,
            task,
            contextId: options.contexts[agent.connection.id],
            signal: options.signal || execution.abortSignal,
            onEvent: (event) => {
              if (progressStates.at(-1) !== event.state) {
                progressStates = [...progressStates, event.state];
              }
              rawEvents = event.rawEvents || rawEvents;
              const sourceChanged = Boolean(
                event.responseSource &&
                responseSource &&
                event.responseSource !== responseSource,
              );
              responseText = appendRemoteResponseText(
                sourceChanged ? "" : responseText,
                event.responseText || "",
                event.responseAppend,
              );
              responseSource = event.responseSource || responseSource;
              if (responseText) {
                writeRemoteResponse(options.writer, {
                  delegationId,
                  connectionId: agent.connection.id,
                  agentName: agent.card.name,
                  text: responseText,
                  state: event.state === "completed"
                    ? "complete"
                    : ["failed", "canceled", "rejected", "interrupted"].includes(event.state)
                      ? "failed"
                      : "streaming",
                });
              }
              writeDelegation(options.writer, delegationId, {
                ...event,
                delegationId,
                skillId,
                progressStates,
                rawEvents,
              });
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
          if (responseText) {
            writeRemoteResponse(options.writer, {
              delegationId,
              connectionId: agent.connection.id,
              agentName: agent.card.name,
              text: responseText,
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
