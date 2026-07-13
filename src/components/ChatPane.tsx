"use client";

import { type FormEvent, useState } from "react";
import { SendHorizontal } from "lucide-react";
import type { ChatMessage } from "@/lib/types";

interface ChatPaneProps {
  messages: ChatMessage[];
  disabled: boolean;
  onSend: (message: string) => Promise<void>;
  onRetry: (messageId: string) => Promise<void>;
  onEditConnection: () => void;
}

export function ChatPane({
  messages,
  disabled,
  onSend,
  onRetry,
  onEditConnection,
}: ChatPaneProps) {
  const [draft, setDraft] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();

    if (!text) {
      return;
    }

    setDraft("");
    await onSend(text);
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        {messages.length === 0 ? (
          <div className="grid h-full place-items-center text-sm text-slate-500">
            Start a chat with the selected agent.
          </div>
        ) : (
          messages.map((message) => (
            <div className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`} key={message.id}>
              <div
                className={`max-w-[78%] rounded-lg border px-4 py-3 text-sm leading-6 ${
                  message.role === "user"
                    ? "border-slate-950 bg-slate-950 text-white"
                    : message.status === "failed"
                      ? "border-rose-200 bg-rose-50 text-rose-900"
                      : "border-slate-200 bg-white text-slate-900"
                }`}
              >
                <div>
                  {message.status === "pending" ? "Waiting for agent..." : message.content}
                </div>
                {message.role === "assistant" && message.status === "failed" ? (
                  <div className="mt-3 flex gap-2">
                    <button
                      className="rounded-md border border-rose-300 px-2 py-1 text-xs font-medium"
                      onClick={() => void onRetry(message.id)}
                      type="button"
                    >
                      Retry
                    </button>
                    {message.errorCode === "MISSING_TOKEN" ||
                    message.errorCode === "UNAUTHORIZED" ? (
                      <button
                        className="rounded-md border border-rose-300 px-2 py-1 text-xs font-medium"
                        onClick={onEditConnection}
                        type="button"
                      >
                        Edit connection
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>
      <form className="flex gap-2 border-t border-slate-200 p-4" onSubmit={submit}>
        <input
          className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          disabled={disabled}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Message the selected agent"
          value={draft}
        />
        <button
          className="inline-flex items-center gap-2 rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          disabled={disabled || !draft.trim()}
          type="submit"
        >
          <SendHorizontal className="h-4 w-4" aria-hidden="true" />
          Send
        </button>
      </form>
    </section>
  );
}
