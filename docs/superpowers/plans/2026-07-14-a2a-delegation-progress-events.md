# A2A Delegation Progress and Raw Events Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace delegation status pills with a phase progress bar and expose the full ordered, bounded history of remote A2A response payloads under nested collapsed technical details.

**Architecture:** Capture and sanitize remote JSON payloads at the A2A transport boundary, carry cumulative raw-event and normalized-state histories through the stable `data-delegation` stream part, and persist them through the existing browser-state sanitizer. Render a protocol-aware progress component from normalized state history; render formatted payloads only after the user opens both native disclosures.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Vercel AI SDK UI messages, Tailwind CSS, Vitest, Testing Library.

## Global Constraints

- Streaming phases are `Delegated -> Submitted -> Working -> Artifact -> Completed`.
- Unary phases are `Delegated -> Waiting -> Completed`.
- Terminal failures replace `Completed` with the actual terminal label.
- Progress is monotonic and skipped intermediate phases count as complete without inventing percentage-complete data.
- Raw history contains remote response payloads only; never store request headers, bearer tokens, cookies, outbound requests, or local discovery data.
- Retain at most 50 raw events per delegation and apply the existing depth, collection, string-length, and credential-key limits.
- `Technical details` and nested `Raw A2A events` use native disclosures and are closed by default.
- Preserve existing direct-chat and front-end-agent routing behavior.
- Run `npm test` after every TypeScript implementation edit, then run `npm run lint` and `npm run build` for final verification.

## File Structure

- Create `src/lib/a2a/raw-events.ts`: shared bounded JSON sanitizer and ordered-history append helper.
- Create `src/lib/a2a/raw-events.test.ts`: sanitizer, order, count, and credential-filter tests.
- Modify `src/lib/agent/types.ts`: add cumulative `progressStates` and `rawEvents` fields to `DelegationEvent`.
- Modify `src/lib/server/a2a-remote.ts`: capture unary and streaming response payloads.
- Modify `src/lib/server/a2a-remote.test.ts`: verify ordered raw-event histories for both transports.
- Modify `src/lib/agent/tools.ts`: carry cumulative progress state and preserve event history on local failures.
- Modify `src/lib/agent/tools.test.ts`: verify stable UI updates include cumulative histories.
- Modify `src/lib/local-store.ts`: sanitize the two new delegation fields.
- Modify `src/lib/local-store.test.ts`: verify bounded persistence and credential filtering.
- Modify `src/components/DelegationTimeline.tsx`: render the progress bar and nested raw-event disclosure.
- Modify `src/components/DelegationTimeline.test.tsx`: verify progress, terminal outcomes, disclosures, JSON order, and accessibility.
- Modify `src/components/AgentChatPane.test.tsx`: update the integration assertion from pill text to accessible progress output.

---

### Task 1: Bounded Raw A2A Event History

**Files:**
- Create: `src/lib/a2a/raw-events.ts`
- Create: `src/lib/a2a/raw-events.test.ts`

**Interfaces:**
- Produces: `sanitizeRawA2AEvents(value: unknown): unknown[]`
- Produces: `appendRawA2AEvent(history: unknown[], payload: unknown): unknown[]`
- Guarantees: JSON-compatible output, maximum 50 events, maximum depth 5, maximum 50 array items or object keys, maximum 20,000 characters per string, and removal of credential-shaped keys.

- [ ] **Step 1: Write failing sanitizer and append tests**

```ts
import { describe, expect, it } from "vitest";
import { appendRawA2AEvent, sanitizeRawA2AEvents } from "./raw-events";

describe("raw A2A event history", () => {
  it("keeps response events in receipt order", () => {
    const first = appendRawA2AEvent([], { result: { status: "working" } });
    const second = appendRawA2AEvent(first, { result: { status: "completed" } });
    expect(second).toEqual([
      { result: { status: "working" } },
      { result: { status: "completed" } },
    ]);
  });

  it("bounds history and removes credential-shaped fields", () => {
    const events = Array.from({ length: 55 }, (_, index) => ({
      index,
      authorization: "Bearer hidden",
      nested: { apiKey: "hidden", value: "visible" },
    }));
    const result = sanitizeRawA2AEvents(events);
    expect(result).toHaveLength(50);
    expect(result[0]).toMatchObject({ index: 0, nested: { value: "visible" } });
    expect(JSON.stringify(result)).not.toContain("hidden");
  });
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `npm test -- src/lib/a2a/raw-events.test.ts`

Expected: FAIL because `./raw-events` does not exist.

- [ ] **Step 3: Implement the bounded sanitizer**

```ts
const RAW_EVENT_LIMIT = 50;
const COLLECTION_LIMIT = 50;
const TEXT_LIMIT = 20_000;
const MAX_DEPTH = 5;
const SENSITIVE_KEY = /authorization|cookie|token|secret|api[_-]?key/i;

function sanitizeJsonValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return undefined;
  if (typeof value === "string") return value.slice(0, TEXT_LIMIT);
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) {
    return value.slice(0, COLLECTION_LIMIT)
      .map((item) => sanitizeJsonValue(item, depth + 1))
      .filter((item) => item !== undefined);
  }
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value).slice(0, COLLECTION_LIMIT)) {
      if (SENSITIVE_KEY.test(key)) continue;
      const sanitized = sanitizeJsonValue(item, depth + 1);
      if (sanitized !== undefined) result[key.slice(0, 100)] = sanitized;
    }
    return result;
  }
  return undefined;
}

export function sanitizeRawA2AEvents(value: unknown): unknown[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, RAW_EVENT_LIMIT)
    .map((event) => sanitizeJsonValue(event))
    .filter((event) => event !== undefined);
}

export function appendRawA2AEvent(history: unknown[], payload: unknown): unknown[] {
  return sanitizeRawA2AEvents([...history, payload]);
}
```

- [ ] **Step 4: Run the focused test and full suite**

Run: `npm test -- src/lib/a2a/raw-events.test.ts && npm test`

Expected: focused tests PASS and the full suite remains green.

- [ ] **Step 5: Commit the utility**

```bash
git add src/lib/a2a/raw-events.ts src/lib/a2a/raw-events.test.ts
git commit -m "feat: bound raw A2A event history"
```

---

### Task 2: Carry Remote Payload and Progress Histories

**Files:**
- Modify: `src/lib/agent/types.ts`
- Modify: `src/lib/server/a2a-remote.ts`
- Modify: `src/lib/server/a2a-remote.test.ts`
- Modify: `src/lib/agent/tools.ts`
- Modify: `src/lib/agent/tools.test.ts`

**Interfaces:**
- Consumes: `appendRawA2AEvent(history, payload)` from Task 1.
- Produces: `DelegationEvent.progressStates?: DelegationState[]`.
- Produces: `DelegationEvent.rawEvents?: unknown[]`.
- Guarantees: one delegation's stable UI part always carries its cumulative state and remote response history.

- [ ] **Step 1: Add failing transport tests for ordered streaming and unary payloads**

Extend the existing streaming test with:

```ts
const emitted = onEvent.mock.calls.map(([event]) => event);
expect(emitted.at(-1)?.rawEvents).toEqual([
  expect.objectContaining({ result: expect.objectContaining({ task: expect.any(Object) }) }),
  expect.objectContaining({ result: expect.objectContaining({ statusUpdate: expect.any(Object) }) }),
  expect.objectContaining({ result: expect.objectContaining({ artifactUpdate: expect.any(Object) }) }),
  expect.objectContaining({ result: expect.objectContaining({ statusUpdate: expect.any(Object) }) }),
]);
```

Extend the unary test with:

```ts
expect(onEvent).toHaveBeenLastCalledWith(expect.objectContaining({
  state: "completed",
  rawEvents: [expect.objectContaining({ result: expect.any(Object) })],
}));
```

- [ ] **Step 2: Run the transport tests and verify RED**

Run: `npm test -- src/lib/server/a2a-remote.test.ts`

Expected: FAIL because transport events do not include `rawEvents`.

- [ ] **Step 3: Capture payloads in both transport paths**

Add `rawEvents?: unknown[]` to `DelegationEvent`. In unary transport, parse the response once, extract text from it, and emit `rawEvents: appendRawA2AEvent([], payload)`. In streaming transport, maintain `let rawEvents: unknown[] = []`; after `parseStreamingEvent(payload)` succeeds, append the payload and include `rawEvents` on the emitted normalized event.

```ts
const payload = await response.json();
const result = extractAssistantText(payload);
await input.onEvent({
  ...baseEvent(agent, protocol),
  state: "completed",
  remoteText: result.text,
  taskId: result.taskId,
  contextId: result.contextId,
  rawEvents: appendRawA2AEvent([], payload),
});
```

```ts
const event = parseStreamingEvent(payload);
rawEvents = appendRawA2AEvent(rawEvents, payload);
await input.onEvent({
  ...baseEvent(agent, protocol),
  state: event.state,
  detail: event.detail,
  remoteText: event.text,
  taskId,
  contextId,
  rawEvents,
});
```

- [ ] **Step 4: Run transport tests and full suite**

Run: `npm test -- src/lib/server/a2a-remote.test.ts && npm test`

Expected: transport tests and full suite PASS.

- [ ] **Step 5: Add a failing tool test for cumulative normalized state and failure preservation**

Make the mocked `sendRemoteTask` emit working and completed events with cumulative raw history, then assert the stable writes contain:

```ts
expect(write).toHaveBeenLastCalledWith({
  type: "data-delegation",
  id: "call-1",
  data: expect.objectContaining({
    state: "completed",
    progressStates: ["delegated", "working", "completed"],
    rawEvents: [{ sequence: 1 }, { sequence: 2 }],
  }),
});
```

For the rejection test, emit a working event before throwing and assert:

```ts
expect(write).toHaveBeenLastCalledWith({
  type: "data-delegation",
  id: "call-failed",
  data: expect.objectContaining({
    state: "failed",
    progressStates: ["delegated", "working", "failed"],
    rawEvents: [{ sequence: 1 }],
  }),
});
```

- [ ] **Step 6: Run the tool test and verify RED**

Run: `npm test -- src/lib/agent/tools.test.ts`

Expected: FAIL because `progressStates` is not carried and failure writes discard history.

- [ ] **Step 7: Implement cumulative histories in the remote tool**

Add `progressStates?: DelegationState[]` to `DelegationEvent`. Inside each tool execution, initialize `let progressStates: DelegationState[] = ["delegated"]` and `let rawEvents: unknown[] = []`. For every remote event, append a state only when it differs from the latest state, update `rawEvents` from the event, and write both arrays. In `catch`, append `failed` and include both retained arrays in the failed event.

```ts
if (progressStates.at(-1) !== event.state) progressStates = [...progressStates, event.state];
rawEvents = event.rawEvents || rawEvents;
writeDelegation(options.writer, delegationId, {
  ...event,
  delegationId,
  skillId,
  progressStates,
  rawEvents,
});
```

- [ ] **Step 8: Run tool tests and full suite**

Run: `npm test -- src/lib/agent/tools.test.ts && npm test`

Expected: tool tests and full suite PASS.

- [ ] **Step 9: Commit transport and stream-model changes**

```bash
git add src/lib/agent/types.ts src/lib/server/a2a-remote.ts src/lib/server/a2a-remote.test.ts src/lib/agent/tools.ts src/lib/agent/tools.test.ts
git commit -m "feat: stream A2A progress and raw event history"
```

---

### Task 3: Persist Sanitized Delegation Histories

**Files:**
- Modify: `src/lib/local-store.ts`
- Modify: `src/lib/local-store.test.ts`

**Interfaces:**
- Consumes: `sanitizeRawA2AEvents(value)` from Task 1.
- Consumes: `DelegationEvent.progressStates` and `DelegationEvent.rawEvents` from Task 2.
- Produces: backward-compatible persisted agent messages with validated state history and sanitized raw payload history.

- [ ] **Step 1: Write a failing persistence test**

Save and reload an agent message whose delegation has valid and invalid states plus 55 raw events containing `authorization` and nested `apiKey` fields. Assert:

```ts
const delegation = loaded.agentMessages?.["agent-session-1"]?.[0]?.parts[0];
expect(delegation).toMatchObject({
  type: "data-delegation",
  data: {
    progressStates: ["delegated", "working", "completed"],
    rawEvents: expect.any(Array),
  },
});
if (delegation?.type === "data-delegation") {
  expect(delegation.data.rawEvents).toHaveLength(50);
  expect(JSON.stringify(delegation.data.rawEvents)).not.toMatch(/Bearer hidden|api-key-hidden/);
}
```

- [ ] **Step 2: Run the local-store test and verify RED**

Run: `npm test -- src/lib/local-store.test.ts`

Expected: FAIL because the sanitizer drops both new fields.

- [ ] **Step 3: Sanitize normalized state and raw payload arrays**

Import `sanitizeRawA2AEvents`. In `sanitizeDelegation`, filter `progressStates` through `DELEGATION_STATES`, cap it at 50 entries, and assign `rawEvents` only when sanitized events exist.

```ts
const progressStates = Array.isArray(record.progressStates)
  ? record.progressStates.slice(0, 50).filter(
      (item): item is DelegationState => typeof item === "string" && DELEGATION_STATES.has(item as DelegationState),
    )
  : [];
const rawEvents = sanitizeRawA2AEvents(record.rawEvents);
```

Return `progressStates: progressStates.length ? progressStates : undefined` and `rawEvents: rawEvents.length ? rawEvents : undefined` with the existing delegation fields.

- [ ] **Step 4: Run the local-store test and full suite**

Run: `npm test -- src/lib/local-store.test.ts && npm test`

Expected: persistence test and full suite PASS.

- [ ] **Step 5: Commit persistence support**

```bash
git add src/lib/local-store.ts src/lib/local-store.test.ts
git commit -m "feat: persist sanitized A2A event histories"
```

---

### Task 4: Render the Delegation Progress Bar and Nested Event Viewer

**Files:**
- Modify: `src/components/DelegationTimeline.tsx`
- Modify: `src/components/DelegationTimeline.test.tsx`
- Modify: `src/components/AgentChatPane.test.tsx`

**Interfaces:**
- Consumes: `DelegationEvent.protocol`, `state`, `progressStates`, and `rawEvents`.
- Produces: accessible `role="progressbar"` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, and a current-phase label.
- Produces: nested, collapsed `Raw A2A events` native disclosure with formatted JSON payloads.

- [ ] **Step 1: Replace pill assertions with failing progress and disclosure tests**

Add component tests that assert:

```ts
const progress = screen.getByRole("progressbar", { name: /Research Agent.*Completed/i });
expect(progress).toHaveAttribute("aria-valuemin", "0");
expect(progress).toHaveAttribute("aria-valuemax", "5");
expect(progress).toHaveAttribute("aria-valuenow", "5");
expect(screen.getByText("Submitted")).toBeInTheDocument();
expect(screen.getByText("Artifact")).toBeInTheDocument();
expect(screen.queryByText(/"sequence": 1/)).not.toBeVisible();

await user.click(screen.getByText("Technical details"));
expect(screen.queryByText(/"sequence": 1/)).not.toBeVisible();
await user.click(screen.getByText("Raw A2A events"));
expect(screen.getByText(/"sequence": 1/)).toBeVisible();
expect(screen.getByText(/"sequence": 2/)).toBeVisible();
```

Add a failed event test with `progressStates: ["delegated", "working", "failed"]` and assert the labels are `Delegated`, `Submitted`, `Working`, `Artifact`, `Failed`, while only progress through `Working` is completed and `Failed` is current. Add unary coverage for `Delegated`, `Waiting`, `Completed`. Assert no `Raw A2A events` summary when `rawEvents` is absent.

- [ ] **Step 2: Run component tests and verify RED**

Run: `npm test -- src/components/DelegationTimeline.test.tsx src/components/AgentChatPane.test.tsx`

Expected: FAIL because the component still renders lifecycle pills and no raw-event disclosure.

- [ ] **Step 3: Implement protocol-aware phase derivation**

Replace `lifecycle()` with a phase model that selects streaming or unary phases, substitutes the terminal failure label, finds the furthest observed non-terminal phase from `progressStates`, and marks the terminal state current without fabricating unobserved work.

```ts
interface Phase {
  state: DelegationState;
  label: string;
  status: "complete" | "current" | "upcoming";
}

const STREAMING_PHASES: DelegationState[] = ["delegated", "submitted", "working", "artifact", "completed"];
const UNARY_PHASES: DelegationState[] = ["delegated", "waiting", "completed"];
const TERMINAL_STATES = new Set<DelegationState>(["completed", "failed", "canceled", "rejected", "interrupted"]);
```

For terminal failure, replace the last phase but calculate completed non-terminal phases from the furthest non-terminal state in `progressStates`. For a successful current state, all earlier phases are complete even when an intermediate remote event was skipped.

- [ ] **Step 4: Render the accessible segmented bar and nested raw events**

Render one labelled progress container, a horizontal track divided evenly by phase count, and visible labels below it. Use slate/violet for upcoming/current/completed success phases and rose for failure terminals. Render raw payloads as numbered `<pre>` blocks using `JSON.stringify(payload, null, 2)` inside nested native disclosures.

```tsx
<div
  aria-label={`${event.agentName} delegation progress: ${current.label}`}
  aria-valuemax={phases.length}
  aria-valuemin={0}
  aria-valuenow={completedCount}
  role="progressbar"
>
  <div className="flex gap-1" aria-hidden="true">
    {phases.map((phase) => (
      <span
        className={`h-2 flex-1 rounded-full ${
          phase.status === "upcoming"
            ? "bg-slate-200"
            : phase.state === "failed" || phase.state === "rejected" || phase.state === "interrupted"
              ? "bg-rose-600"
              : "bg-violet-600"
        }`}
        key={phase.state}
      />
    ))}
  </div>
  <div className="mt-1 grid gap-1 text-[10px] text-slate-600" style={{ gridTemplateColumns: `repeat(${phases.length}, minmax(0, 1fr))` }}>
    {phases.map((phase) => (
      <span className="truncate text-center" key={phase.state}>{phase.label}</span>
    ))}
  </div>
</div>
```

```tsx
{event.rawEvents?.length ? (
  <details className="mt-3 border-t border-slate-200 pt-2">
    <summary className="cursor-pointer font-medium">Raw A2A events</summary>
    <div className="mt-2 space-y-2">
      {event.rawEvents.map((payload, index) => (
        <div key={index}>
          <div className="font-medium">Event {index + 1}</div>
          <pre className="mt-1 max-w-full overflow-x-auto rounded bg-slate-950 p-2 text-[11px] text-slate-100">
            {JSON.stringify(payload, null, 2)}
          </pre>
        </div>
      ))}
    </div>
  </details>
) : null}
```

- [ ] **Step 5: Run component tests and full suite**

Run: `npm test -- src/components/DelegationTimeline.test.tsx src/components/AgentChatPane.test.tsx && npm test`

Expected: component tests and full suite PASS.

- [ ] **Step 6: Commit the UI**

```bash
git add src/components/DelegationTimeline.tsx src/components/DelegationTimeline.test.tsx src/components/AgentChatPane.test.tsx
git commit -m "feat: show A2A delegation progress and raw events"
```

---

### Task 5: Final Verification

**Files:**
- Verify: all files changed in Tasks 1-4

**Interfaces:**
- Consumes: the completed progress, history, persistence, and UI changes.
- Produces: evidence that tests, static analysis, and the production build pass together.

- [ ] **Step 1: Run the complete automated test suite**

Run: `npm test`

Expected: all Vitest files and tests PASS with no unhandled errors.

- [ ] **Step 2: Run lint**

Run: `npm run lint`

Expected: exit code 0 with no ESLint errors.

- [ ] **Step 3: Run the production build**

Run: `npm run build`

Expected: Next.js production compilation and static generation complete successfully.

- [ ] **Step 4: Review the final diff against the approved spec**

Run: `git diff HEAD~4 --check && git status --short`

Expected: no whitespace errors and a clean working tree after the task commits.

- [ ] **Step 5: Record the verification result**

Do not change product code. Report the exact test file/test counts, lint result, build result, and commit IDs produced by the implementation.
