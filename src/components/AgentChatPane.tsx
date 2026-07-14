"use client";

import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { SendHorizontal, Square } from "lucide-react";
import type {
  AgentUIMessage,
  DelegationEvent,
  RemoteContextMap,
} from "@/lib/agent/types";
import type { ConnectionMetadata } from "@/lib/types";
import { DelegationTimeline } from "./DelegationTimeline";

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
  const [draft, setDraft] = useState("");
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

  useEffect(() => {
    onMessagesChangeRef.current = onMessagesChange;
  }, [onMessagesChange]);

  useEffect(() => {
    onMessagesChangeRef.current(sessionId, messages);
  }, [messages, sessionId]);

  const requestBody = {
    sessionId,
    connections,
    remoteContexts,
  };

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const text = draft.trim();
    if (!text || active) {
      return;
    }
    setDraft("");
    await sendMessage({ text }, { body: requestBody });
  }

  async function retry(): Promise<void> {
    clearError();
    await regenerate({ body: requestBody });
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="border-b border-slate-200 bg-white px-6 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">Front-end agent</h2>
            <p className="text-xs text-slate-500">
              {eligibleCount} remote {eligibleCount === 1 ? "agent" : "agents"} eligible
            </p>
          </div>
          {active ? (
            <button
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
              onClick={() => void stop()}
              type="button"
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              Stop
            </button>
          ) : null}
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        {messages.length === 0 ? (
          <div className="grid h-full place-items-center text-center text-sm text-slate-500">
            Ask the front-end agent to coordinate your configured A2A agents.
          </div>
        ) : (
          messages.map((message) => (
            <div
              className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              key={message.id}
            >
              <div
                className={`max-w-[82%] rounded-lg border px-4 py-3 text-sm leading-6 ${
                  message.role === "user"
                    ? "border-slate-950 bg-slate-950 text-white"
                    : "border-slate-200 bg-white text-slate-900"
                }`}
              >
                {message.parts.map((part, index) => {
                  if (part.type === "text") {
                    return <div className="whitespace-pre-wrap" key={`text-${index}`}>{part.text}</div>;
                  }
                  if (part.type === "data-delegation") {
                    const delegation = readDelegation(part.data);
                    return delegation ? (
                      <DelegationTimeline
                        event={delegation}
                        key={part.id || delegation.delegationId}
                        onEditConnection={onEditConnection}
                      />
                    ) : null;
                  }
                  return null;
                })}
              </div>
            </div>
          ))
        )}
        {error ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
            <div>{error.message}</div>
            <button
              className="mt-2 rounded-md border border-rose-300 px-2 py-1 text-xs font-medium"
              onClick={() => void retry()}
              type="button"
            >
              Retry
            </button>
          </div>
        ) : null}
      </div>
      <form className="flex gap-2 border-t border-slate-200 bg-white p-4" onSubmit={submit}>
        <input
          className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          disabled={active}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Message the front-end agent"
          value={draft}
        />
        <button
          className="inline-flex items-center gap-2 rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          disabled={active || !draft.trim()}
          type="submit"
        >
          <SendHorizontal className="h-4 w-4" aria-hidden="true" />
          Send
        </button>
      </form>
    </section>
  );
}
