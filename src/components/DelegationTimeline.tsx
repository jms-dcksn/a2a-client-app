"use client";

import type { DelegationEvent, DelegationState } from "@/lib/agent/types";

const STATE_LABELS: Record<DelegationState, string> = {
  discovery_failed: "Discovery failed",
  delegated: "Delegated",
  waiting: "Waiting",
  submitted: "Submitted",
  working: "Working",
  artifact: "Artifact received",
  completed: "Completed",
  failed: "Failed",
  canceled: "Canceled",
  rejected: "Rejected",
  interrupted: "Interrupted",
};

function lifecycle(event: DelegationEvent): string[] {
  if (event.state === "discovery_failed") {
    return [STATE_LABELS.discovery_failed];
  }
  const stages = [STATE_LABELS.delegated];
  const terminal = ["completed", "failed", "canceled", "rejected", "interrupted"]
    .includes(event.state);
  if (event.protocol === "unary") {
    if (event.state !== "delegated") {
      stages.push(STATE_LABELS.waiting);
    }
  } else if (
    event.state !== "delegated" &&
    event.state !== "submitted"
  ) {
    stages.push(STATE_LABELS.working);
  } else if (event.state === "submitted") {
    stages.push(STATE_LABELS.submitted);
  }
  if (event.state === "artifact") {
    stages.push(STATE_LABELS.artifact);
  } else if (terminal) {
    stages.push(STATE_LABELS[event.state]);
  }
  return stages;
}

export function DelegationTimeline({
  event,
  onEditConnection,
}: {
  event: DelegationEvent;
  onEditConnection: (connectionId: string) => void;
}) {
  const failed = ["failed", "rejected", "interrupted", "discovery_failed"]
    .includes(event.state);
  const canEdit = event.errorCode === "MISSING_TOKEN" || event.errorCode === "UNAUTHORIZED";

  return (
    <section
      aria-label={`Delegation to ${event.agentName}`}
      className={`my-3 rounded-lg border p-3 ${
        failed ? "border-rose-200 bg-rose-50" : "border-violet-200 bg-violet-50"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-950">{event.agentName}</span>
        <span className="text-xs text-slate-500">
          {event.protocol === "streaming" ? "A2A stream" : event.protocol === "unary" ? "A2A unary" : "A2A"}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-700">
        {lifecycle(event).map((stage, index) => (
          <span className="inline-flex items-center gap-1" key={`${stage}-${index}`}>
            {index > 0 ? <span aria-hidden="true">→</span> : null}
            <span className="rounded-full border border-current/20 bg-white/70 px-2 py-0.5">
              {stage}
            </span>
          </span>
        ))}
      </div>
      {event.detail ? <p className="mt-2 text-xs text-slate-700">{event.detail}</p> : null}
      {canEdit ? (
        <button
          className="mt-2 rounded-md border border-rose-300 px-2 py-1 text-xs font-medium text-rose-900"
          onClick={() => onEditConnection(event.connectionId)}
          type="button"
        >
          Edit connection
        </button>
      ) : null}
      <details className="mt-2 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium">Technical details</summary>
        <dl className="mt-2 grid gap-1 break-words">
          {event.skillId ? <div>Skill: {event.skillId}</div> : null}
          {event.taskId ? <div>Task ID: {event.taskId}</div> : null}
          {event.contextId ? <div>Context ID: {event.contextId}</div> : null}
          {event.remoteText ? (
            <div>
              <span>Remote response: </span>
              <span>{event.remoteText}</span>
            </div>
          ) : null}
          {event.errorCode ? <div>Error code: {event.errorCode}</div> : null}
        </dl>
      </details>
    </section>
  );
}
