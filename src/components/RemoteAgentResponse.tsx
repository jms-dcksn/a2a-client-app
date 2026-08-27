"use client";

import { MessageResponse } from "@/components/ai-elements/message";
import type { RemoteAgentResponse } from "@/lib/agent/types";

export function RemoteAgentResponseCard({
  response,
}: {
  response: RemoteAgentResponse;
}) {
  return (
    <article
      aria-label={`Response from ${response.agentName}`}
      className={`rounded-lg border bg-card px-4 py-3 text-card-foreground text-sm ${
        response.state === "failed"
          ? "border-destructive/30"
          : "border-violet-300 dark:border-violet-900"
      }`}
    >
      <header className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <span className="font-semibold text-violet-900 text-xs dark:text-violet-300">
          {response.agentName}
        </span>
        <span className="font-medium text-[10px] text-muted-foreground uppercase tracking-wide">
          Remote agent
        </span>
      </header>
      {response.state === "failed" ? (
        <p className="mb-2 font-medium text-destructive text-xs">Partial response</p>
      ) : null}
      <div className="min-w-0 leading-6">
        <MessageResponse isAnimating={response.state === "streaming"}>
          {response.text}
        </MessageResponse>
      </div>
    </article>
  );
}
