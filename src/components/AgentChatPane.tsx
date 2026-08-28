"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type ChatStatus, type ToolUIPart } from "ai";
import { RefreshCcwIcon } from "lucide-react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageActions,
  MessageAction,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Spinner } from "@/components/ui/spinner";
import { buildToolLabels, toolLabel } from "@/lib/agent/tool-labels";
import type {
  AgentUIMessage,
  DelegationEvent,
  RemoteAgentResponse,
  RemoteContextMap,
} from "@/lib/agent/types";
import type { ConnectionMetadata } from "@/lib/types";
import { CopyButton } from "./CopyButton";
import { DelegationTimeline } from "./DelegationTimeline";
import { RemoteAgentResponseCard } from "./RemoteAgentResponse";

function readDelegation(value: unknown): DelegationEvent | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const event = value as Partial<DelegationEvent>;
  if (
    typeof event.delegationId !== "string" ||
    typeof event.connectionId !== "string" ||
    typeof event.agentName !== "string" ||
    typeof event.state !== "string"
  ) {
    return undefined;
  }
  return event as DelegationEvent;
}

function readRemoteResponse(value: unknown): RemoteAgentResponse | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const response = value as Partial<RemoteAgentResponse>;
  if (
    typeof response.delegationId !== "string" ||
    typeof response.connectionId !== "string" ||
    typeof response.agentName !== "string" ||
    typeof response.text !== "string" ||
    !response.text.trim() ||
    !["streaming", "complete", "failed"].includes(String(response.state))
  ) {
    return undefined;
  }
  return response as RemoteAgentResponse;
}

/**
 * Delegation states that mean the remote agent still owes us something. Used
 * to decide whether the live status line should keep spinning.
 */
const LIVE_DELEGATION_STATES: ReadonlySet<string> = new Set([
  "delegated",
  "waiting",
  "submitted",
  "working",
  "artifact",
]);

const HANDOFF_LABELS: Record<string, string> = {
  "approval-requested": "Awaiting approval",
  "approval-responded": "Approved",
  "input-available": "Delegating",
  "input-streaming": "Preparing delegation",
  "output-available": "Completed",
  "output-denied": "Denied",
  "output-error": "Failed",
};

/**
 * The compact stand-in for a delegation the orchestrator has called but that
 * has not reported an A2A event yet. Once the first `data-delegation` event
 * arrives, `DelegationTimeline` takes over and this is dropped, so a single
 * delegation never renders twice.
 */
function DelegationHandoff({
  agentName,
  errorText,
  state,
}: {
  agentName: string;
  errorText?: string;
  state: ToolUIPart["state"];
}) {
  const failed = state === "output-error" || state === "output-denied";
  const settled = state.startsWith("output-") || state === "approval-responded";

  return (
    <section
      aria-label={`Delegation to ${agentName}`}
      className={`flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs ${
        failed ? "border-destructive/40 text-destructive" : "text-muted-foreground"
      }`}
    >
      {settled ? null : <Spinner className="size-3.5" />}
      <span className="font-semibold text-foreground">{agentName}</span>
      <span>{HANDOFF_LABELS[state] || state}</span>
      {errorText ? <span className="basis-full">{errorText}</span> : null}
    </section>
  );
}

/**
 * A turn can spend many seconds inside model reasoning or a remote call that
 * has not reported progress yet, and an assistant message exists long before
 * it has anything to show. Deriving the label from the newest meaningful part
 * keeps a live turn from ever looking stalled, while staying quiet once real
 * tokens are on screen.
 */
function activityLabel(
  status: ChatStatus,
  message: AgentUIMessage | undefined,
  labels: Record<string, string>,
): string | undefined {
  if (status === "submitted") {
    return "Contacting the front-end agent...";
  }
  if (status !== "streaming") {
    return undefined;
  }
  if (!message || message.role !== "assistant") {
    return "Contacting the front-end agent...";
  }

  for (let index = message.parts.length - 1; index >= 0; index -= 1) {
    const part = message.parts[index];

    if (part.type === "text") {
      if (part.text.trim()) {
        return undefined;
      }
      continue;
    }

    if (part.type === "reasoning") {
      return "The front-end agent is thinking...";
    }

    if (part.type === "data-remote-response") {
      const response = readRemoteResponse(part.data);
      if (response?.state === "streaming") {
        return `${response.agentName} is responding...`;
      }
      continue;
    }

    if (part.type === "data-delegation") {
      const delegation = readDelegation(part.data);
      if (delegation && LIVE_DELEGATION_STATES.has(delegation.state)) {
        return `Waiting for ${delegation.agentName}...`;
      }
      continue;
    }

    if (part.type.startsWith("tool-")) {
      const toolPart = part as ToolUIPart;
      if (
        toolPart.state === "input-streaming" ||
        toolPart.state === "input-available"
      ) {
        const name = toolPart.type.slice("tool-".length);
        return `Delegating to ${toolLabel(name, labels)}...`;
      }
      continue;
    }
  }

  return "The front-end agent is working...";
}

/** Concatenates an assistant turn's own text, for the copy action. */
function assistantText(message: AgentUIMessage): string {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => (part as { text: string }).text)
    .join("\n\n")
    .trim();
}

export function AgentChatPane({
  sessionId,
  initialMessages,
  connections,
  remoteContexts,
  eligibleCount,
  onMessagesChange,
  onEditConnection,
}: {
  sessionId: string;
  initialMessages: AgentUIMessage[];
  connections: ConnectionMetadata[];
  remoteContexts: RemoteContextMap;
  eligibleCount: number;
  onMessagesChange: (sessionId: string, messages: AgentUIMessage[]) => void;
  onEditConnection: (connectionId: string) => void;
}) {
  // The textarea stays uncontrolled so PromptInput's own form.reset() clears
  // it. Track only whether it has content, to drive the submit button.
  const [hasText, setHasText] = useState(false);
  const onMessagesChangeRef = useRef(onMessagesChange);
  const transport = useMemo(
    () => new DefaultChatTransport<AgentUIMessage>({ api: "/api/agent" }),
    [],
  );
  const {
    messages,
    status,
    error,
    sendMessage,
    regenerate,
    stop,
    clearError,
  } = useChat<AgentUIMessage>({
    id: sessionId,
    messages: initialMessages,
    transport,
    experimental_throttle: 50,
  });
  const active = status === "submitted" || status === "streaming";
  const latestMessagesRef = useRef(messages);
  const activeRef = useRef(active);

  useEffect(() => {
    onMessagesChangeRef.current = onMessagesChange;
    latestMessagesRef.current = messages;
    activeRef.current = active;
  }, [active, messages, onMessagesChange]);

  useEffect(() => {
    if (active) {
      return;
    }
    onMessagesChangeRef.current(sessionId, messages);
  }, [active, messages, sessionId]);

  useEffect(() => {
    return () => {
      if (activeRef.current) {
        onMessagesChangeRef.current(sessionId, latestMessagesRef.current);
      }
    };
  }, [sessionId]);

  const toolLabels = useMemo(() => buildToolLabels(connections), [connections]);

  const requestBody = {
    sessionId,
    connections,
    remoteContexts,
  };

  async function submit(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed || active) {
      return;
    }
    setHasText(false);
    await sendMessage({ text: trimmed }, { body: requestBody });
  }

  async function retry(): Promise<void> {
    clearError();
    await regenerate({ body: requestBody });
  }

  const activity = activityLabel(status, messages.at(-1), toolLabels);

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="border-b bg-card px-6 py-3">
        <div>
          <h2 className="font-semibold text-foreground text-sm">Front-end agent</h2>
          <p className="text-muted-foreground text-xs">
            {eligibleCount} remote {eligibleCount === 1 ? "agent" : "agents"} eligible
          </p>
        </div>
      </header>

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="min-h-full gap-4 px-6 py-5">
          {messages.length === 0 ? (
            <ConversationEmptyState
              className="flex-1"
              description="Ask the front-end agent to coordinate your configured A2A agents."
              title="No messages yet"
            />
          ) : (
            messages.map((message) => {
              if (message.role === "user") {
                return (
                  <Message from="user" key={message.id}>
                    <MessageContent>
                      {message.parts.map((part, index) =>
                        part.type === "text" ? (
                          <div className="whitespace-pre-wrap" key={`text-${index}`}>
                            {part.text}
                          </div>
                        ) : null,
                      )}
                    </MessageContent>
                  </Message>
                );
              }

              const copyText = assistantText(message);
              const delegatedCallIds = new Set(
                message.parts
                  .map((part) =>
                    part.type === "data-delegation"
                      ? readDelegation(part.data)?.delegationId
                      : undefined,
                  )
                  .filter((id): id is string => Boolean(id)),
              );

              return (
                <Message from="assistant" key={message.id}>
                  <MessageContent className="w-full gap-3">
                    {message.parts.map((part, index) => {
                      if (part.type === "text" && part.text) {
                        return (
                          <article aria-label="Front-end agent" key={`text-${index}`}>
                            <MessageResponse>{part.text}</MessageResponse>
                          </article>
                        );
                      }

                      if (part.type === "data-delegation") {
                        const delegation = readDelegation(part.data);
                        return delegation ? (
                          <DelegationTimeline
                            event={delegation}
                            key={`delegation-${part.id || delegation.delegationId}`}
                            onEditConnection={onEditConnection}
                          />
                        ) : null;
                      }

                      if (part.type === "data-remote-response") {
                        const response = readRemoteResponse(part.data);
                        return response ? (
                          <RemoteAgentResponseCard
                            key={`remote-${part.id || response.delegationId}`}
                            response={response}
                          />
                        ) : null;
                      }

                      if (part.type.startsWith("tool-")) {
                        const toolPart = part as ToolUIPart;
                        // A delegation event carries the tool call id, so once
                        // one arrives the timeline below already tells this
                        // call's story. Rendering the raw tool card too would
                        // repeat the agent name and dump the task and context
                        // GUIDs into the transcript.
                        if (delegatedCallIds.has(toolPart.toolCallId)) {
                          return null;
                        }
                        const name = toolPart.type.slice("tool-".length);
                        return (
                          <DelegationHandoff
                            agentName={toolLabel(name, toolLabels)}
                            errorText={toolPart.errorText}
                            key={`tool-${toolPart.toolCallId || index}`}
                            state={toolPart.state}
                          />
                        );
                      }

                      return null;
                    })}

                    {copyText && !active ? (
                      <MessageActions>
                        <CopyButton text={copyText} />
                        <MessageAction
                          label="Regenerate"
                          onClick={() => void retry()}
                          tooltip="Regenerate"
                        >
                          <RefreshCcwIcon className="size-4" />
                        </MessageAction>
                      </MessageActions>
                    ) : null}
                  </MessageContent>
                </Message>
              );
            })
          )}

          {activity ? (
            <div
              className="flex items-center gap-2 text-muted-foreground text-sm"
              role="status"
            >
              <Spinner />
              {activity}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-destructive text-sm">
              <div>{error.message}</div>
              <button
                className="mt-2 rounded-md border border-destructive/40 px-2 py-1 font-medium text-xs"
                onClick={() => void retry()}
                type="button"
              >
                Retry
              </button>
            </div>
          ) : null}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <PromptInput
        className="border-t bg-card px-4 py-4 md:px-6"
        onSubmit={(message) => void submit(message.text)}
      >
        <PromptInputBody>
          <PromptInputTextarea
            onChange={(event) => setHasText(event.target.value.trim().length > 0)}
            className="min-h-11"
            placeholder="Message the front-end agent"
          />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputTools />
          <PromptInputSubmit
            disabled={!active && !hasText}
            onStop={() => void stop()}
            status={status}
          />
        </PromptInputFooter>
      </PromptInput>
    </section>
  );
}
