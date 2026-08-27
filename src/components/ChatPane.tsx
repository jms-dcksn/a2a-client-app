"use client";

import { useState } from "react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageActions,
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
import type { ChatMessage } from "@/lib/types";
import { CopyButton } from "./CopyButton";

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
  const pending = messages.some((message) => message.status === "pending");
  // The textarea stays uncontrolled so PromptInput's own form.reset() clears
  // it. Track only whether it has content, to drive the submit button.
  const [hasText, setHasText] = useState(false);

  async function submit(text: string): Promise<void> {
    const trimmed = text.trim();

    if (!trimmed || disabled) {
      return;
    }

    setHasText(false);
    await onSend(trimmed);
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="min-h-full gap-4 px-6 py-5">
          {messages.length === 0 ? (
            <ConversationEmptyState
              className="flex-1"
              description="Start a chat with the selected agent."
              title="No messages yet"
            />
          ) : (
            messages.map((message) => {
              if (message.role === "user") {
                return (
                  <Message from="user" key={message.id}>
                    <MessageContent>
                      <div className="whitespace-pre-wrap">{message.content}</div>
                    </MessageContent>
                  </Message>
                );
              }

              if (message.status === "pending") {
                return (
                  <Message from="assistant" key={message.id}>
                    <MessageContent>
                      <div
                        className="flex items-center gap-2 text-muted-foreground"
                        role="status"
                      >
                        <Spinner />
                        Waiting for agent...
                      </div>
                    </MessageContent>
                  </Message>
                );
              }

              if (message.status === "failed") {
                return (
                  <Message from="assistant" key={message.id}>
                    <MessageContent className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-destructive">
                      <div>{message.content}</div>
                      <div className="mt-3 flex gap-2">
                        <button
                          className="rounded-md border border-destructive/40 px-2 py-1 font-medium text-xs"
                          onClick={() => void onRetry(message.id)}
                          type="button"
                        >
                          Retry
                        </button>
                        {message.errorCode === "MISSING_TOKEN" ||
                        message.errorCode === "UNAUTHORIZED" ? (
                          <button
                            className="rounded-md border border-destructive/40 px-2 py-1 font-medium text-xs"
                            onClick={onEditConnection}
                            type="button"
                          >
                            Edit connection
                          </button>
                        ) : null}
                      </div>
                    </MessageContent>
                  </Message>
                );
              }

              return (
                <Message from="assistant" key={message.id}>
                  <MessageContent className="w-full gap-3">
                    <MessageResponse>{message.content}</MessageResponse>
                    <MessageActions>
                      <CopyButton text={message.content} />
                    </MessageActions>
                  </MessageContent>
                </Message>
              );
            })
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <PromptInput
        className="rounded-none border-0 border-t bg-card"
        onSubmit={(message) => void submit(message.text)}
      >
        <PromptInputBody>
          <PromptInputTextarea
            disabled={disabled}
            onChange={(event) => setHasText(event.target.value.trim().length > 0)}
            className="min-h-11"
            placeholder="Message the selected agent"
          />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputTools />
          <PromptInputSubmit
            disabled={disabled || pending || !hasText}
            status={pending ? "submitted" : undefined}
          />
        </PromptInputFooter>
      </PromptInput>
    </section>
  );
}
