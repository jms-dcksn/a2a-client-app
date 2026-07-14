"use client";

import type { DelegationEvent, DelegationState } from "@/lib/agent/types";

const STATE_LABELS: Record<DelegationState, string> = {
  discovery_failed: "Discovery failed",
  delegated: "Delegated",
  waiting: "Waiting",
  submitted: "Submitted",
  working: "Working",
  artifact: "Artifact",
  completed: "Completed",
  failed: "Failed",
  canceled: "Canceled",
  rejected: "Rejected",
  interrupted: "Interrupted",
};

type PhaseStatus = "complete" | "current" | "upcoming";

interface Phase {
  state: DelegationState;
  label: string;
  status: PhaseStatus;
}

const STREAMING_PHASES: DelegationState[] = [
  "delegated",
  "submitted",
  "working",
  "artifact",
  "completed",
];
const UNARY_PHASES: DelegationState[] = [
  "delegated",
  "waiting",
  "completed",
];
const TERMINAL_STATES = new Set<DelegationState>([
  "completed",
  "failed",
  "canceled",
  "rejected",
  "interrupted",
]);
const FAILURE_STATES = new Set<DelegationState>([
  "discovery_failed",
  "failed",
  "canceled",
  "rejected",
  "interrupted",
]);

function progressPhases(event: DelegationEvent): {
  phases: Phase[];
  current: Phase;
  value: number;
} {
  if (event.state === "discovery_failed") {
    const current: Phase = {
      state: event.state,
      label: STATE_LABELS[event.state],
      status: "current",
    };
    return { phases: [current], current, value: 1 };
  }

  const base = event.protocol === "unary" ? UNARY_PHASES : STREAMING_PHASES;
  const terminal = TERMINAL_STATES.has(event.state);
  const terminalState = terminal ? event.state : "completed";
  const phaseStates = [...base.slice(0, -1), terminalState];
  const observed = event.progressStates?.length
    ? event.progressStates
    : [event.state];
  let furthestNonTerminalIndex = -1;

  for (const state of observed) {
    const index = base.indexOf(state);
    if (index >= 0 && index < base.length - 1) {
      furthestNonTerminalIndex = Math.max(furthestNonTerminalIndex, index);
    }
  }

  if (event.state === "completed") {
    furthestNonTerminalIndex = base.length - 2;
  }
  const currentNonTerminalIndex = terminal ? -1 : base.indexOf(event.state);
  const phases = phaseStates.map((state, index): Phase => {
    let status: PhaseStatus = "upcoming";
    if (index === phaseStates.length - 1 && terminal) {
      status = "current";
    } else if (index === currentNonTerminalIndex) {
      status = "current";
    } else if (index <= furthestNonTerminalIndex) {
      status = "complete";
    }
    return { state, label: STATE_LABELS[state], status };
  });
  const current = phases.find((phase) => phase.status === "current") || phases[0];
  const value = event.state === "completed"
    ? phases.length
    : terminal
      ? furthestNonTerminalIndex + 1
      : currentNonTerminalIndex + 1;

  return { phases, current, value };
}

export function DelegationTimeline({
  event,
  onEditConnection,
}: {
  event: DelegationEvent;
  onEditConnection: (connectionId: string) => void;
}) {
  const failed = FAILURE_STATES.has(event.state);
  const canEdit = event.errorCode === "MISSING_TOKEN" || event.errorCode === "UNAUTHORIZED";
  const progress = progressPhases(event);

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
      <div
        aria-label={`${event.agentName} delegation progress: ${progress.current.label}`}
        aria-valuemax={progress.phases.length}
        aria-valuemin={0}
        aria-valuenow={progress.value}
        className="mt-3"
        role="progressbar"
      >
        <div className="flex gap-1" aria-hidden="true">
          {progress.phases.map((phase, index) => (
            <span
              className={`h-2 flex-1 rounded-full transition-colors ${
                phase.status === "upcoming"
                  ? "bg-slate-200"
                  : FAILURE_STATES.has(phase.state)
                    ? "bg-rose-600"
                    : phase.status === "current"
                      ? "bg-violet-600 ring-2 ring-violet-200"
                      : "bg-violet-500"
              }`}
              key={`${phase.state}-${index}`}
            />
          ))}
        </div>
        <div
          className="mt-1 grid gap-1 text-[10px] leading-4 text-slate-600"
          style={{
            gridTemplateColumns: `repeat(${progress.phases.length}, minmax(0, 1fr))`,
          }}
        >
          {progress.phases.map((phase, index) => (
            <span
              className={`truncate text-center ${
                phase.status === "current" ? "font-semibold text-slate-900" : ""
              }`}
              data-status={phase.status}
              key={`${phase.state}-${index}`}
              title={phase.label}
            >
              {phase.label}
            </span>
          ))}
        </div>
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
        {event.rawEvents?.length ? (
          <details className="mt-3 border-t border-slate-200 pt-2">
            <summary className="cursor-pointer font-medium">Raw A2A events</summary>
            <div className="mt-2 space-y-2">
              {event.rawEvents.map((payload, index) => (
                <div key={index}>
                  <div className="font-medium">Event {index + 1}</div>
                  <pre className="mt-1 max-w-full overflow-x-auto rounded bg-slate-950 p-2 text-[11px] leading-4 text-slate-100">
                    {JSON.stringify(payload, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </details>
    </section>
  );
}
