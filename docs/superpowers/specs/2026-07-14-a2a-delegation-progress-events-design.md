# A2A Delegation Progress and Raw Events Design

## Purpose

Replace the delegation lifecycle pills in agent-mode chat with a protocol-aware
progress bar, and let users inspect the full ordered history of raw response
events received from the delegated A2A agent.

The synthesized front-end-agent response remains the primary user-facing
answer. Protocol payloads remain hidden behind nested disclosures unless the
user explicitly opens them.

## Approved Behavior

- Streaming delegations show these progress phases:
  `Delegated -> Submitted -> Working -> Artifact -> Completed`.
- Unary delegations show these progress phases:
  `Delegated -> Waiting -> Completed`.
- Completed phases are filled, the current phase is emphasized, and future
  phases remain unfilled.
- A terminal failure, cancellation, rejection, or interruption replaces the
  successful terminal label with the actual outcome and uses failure styling.
- Discovery failures remain a single failure state because no remote
  delegation began.
- Phase advancement is monotonic. If a remote agent omits an intermediate
  event, the bar advances to the received phase and treats preceding phases as
  complete.
- Repeated updates for the same phase do not add duplicate progress phases.
- `Technical details` remains collapsed by default.
- Inside it, `Raw A2A events` is a second disclosure that is also collapsed by
  default.
- Opening `Raw A2A events` shows the complete retained response-event history
  in receipt order as formatted JSON.
- Locally generated `Delegated`, `Waiting`, discovery, and error entries are
  not labeled as raw A2A response events.

## Data Flow

The A2A transport already receives each streaming SSE JSON payload before it
normalizes that payload into a `DelegationEvent`. It will retain each received
payload in an ordered history for the active delegation. Unary transport will
retain its single parsed JSON response in the same history shape.

Every normalized delegation update written to the AI SDK UI stream reuses the
stable delegation part ID. Because later writes reconcile with earlier writes,
each update will carry the cumulative retained history rather than only the
newest payload. This preserves the complete history in the final UI message
and in locally persisted agent sessions.

The delegation event model gains an optional raw-event array. No outbound
request, HTTP header, bearer token, cookie, or local discovery result is added
to this array. The history is bounded by both event count and sanitized value
size so an untrusted remote stream cannot create unbounded browser or local
storage state. Existing credential-key filtering in the local-state boundary
continues to remove credential-shaped fields before persistence.

## Components

### A2A transport adapter

The transport captures the original parsed response payload alongside each
normalized event. It maintains receipt order and passes a bounded cumulative
history through the existing progress callback. Streaming and unary paths use
the same history contract.

### Delegation event stream

The dynamic remote-agent tool includes the cumulative raw history when it
writes each `data-delegation` update. The history belongs to one delegation ID
and is never shared across agents or tool calls.

### Delegation progress component

`DelegationTimeline` derives a fixed phase sequence from the protocol and
current state. It renders one accessible progress indicator with visible phase
labels. Filled segments communicate completed progress without inventing a
percentage supplied by the remote agent.

The existing detail text and connection-repair action remain unchanged.
Technical metadata remains in the outer disclosure. When retained events are
available, a nested `Raw A2A events` disclosure renders each numbered payload
as formatted JSON in a horizontally scrollable code block. If no response
payloads were retained, the nested disclosure is omitted.

### Local persistence boundary

The agent-message sanitizer accepts only bounded JSON-compatible raw event
values. It keeps the existing filtering for sensitive key names, depth,
collection size, and string length. Older saved messages without raw events
remain valid.

## Error and Edge-Case Behavior

- Unknown or malformed A2A events continue to fail through the existing typed
  transport error path; only successfully parsed JSON payloads are eligible for
  display.
- A stream that skips `Submitted` or `Artifact` still advances the progress bar
  to its current normalized state.
- A failure after prior progress retains the response events received before
  the failure. Locally generated exception text remains in the existing error
  fields, not in the raw response history.
- Unary agents show no fabricated remote progress between `Waiting` and the
  final response.
- Raw JSON is rendered as text, never interpreted as HTML.

## Accessibility

- The progress indicator has an accessible label that names the delegated
  agent and exposes the current phase.
- Phase meaning does not depend on color alone; every phase has a visible text
  label and current/completed styling.
- Both disclosure levels use native `details` and `summary` elements and are
  closed by default.
- Raw payload code blocks remain keyboard-scrollable when their content is
  wider than the chat card.

## Testing and Verification

Implementation will follow test-first development and cover:

- ordered capture of every streaming payload;
- capture of the unary JSON response;
- cumulative raw history on stable delegation stream updates;
- bounded and credential-filtered local persistence;
- streaming, unary, skipped-phase, and terminal-failure progress rendering;
- collapsed outer and nested disclosures;
- ordered formatted raw JSON after both disclosures are opened;
- omission of credential fields and raw-event UI when no response events exist;
- accessible progress and disclosure labels.

After each JavaScript or TypeScript modification, run `npm test` as required by
the workspace instructions. Final verification includes the full `npm test`
suite, `npm run lint`, and `npm run build`.

## Out of Scope

- Estimating percentage complete or remaining duration.
- Polling agents that do not advertise streaming.
- Displaying outbound requests, authorization data, or discovery responses.
- A standalone protocol-log screen, export workflow, or server-side log store.
- Changing the front-end agent's routing or synthesis behavior.
