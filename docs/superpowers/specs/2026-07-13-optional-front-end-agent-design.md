# Optional Front-End Agent Design

## Purpose

Add an optional server-side orchestration agent to `a2a-client`. When agent
mode is enabled, this agent becomes the default chat participant. It discovers
the capabilities of configured remote A2A agents from fresh Agent Cards,
delegates work to one or more suitable agents, streams protocol progress when
available, and synthesizes the remote results for the user.

Direct chat remains available and keeps its current behavior. The feature is a
demo-grade illustration of dynamic A2A discovery and delegation, not a
production agent registry or durable task-management system.

## Approved Product Behavior

- The user can toggle agent mode on or off.
- Agent mode is session-level. Enabling it creates or selects an orchestrator
  session; disabling it restores the most recent direct-agent session.
- The mode preference persists locally and remains the default after reload
  until the user changes it.
- Direct sessions remain bound to one selected remote connection.
- Orchestrator sessions may use every configured connection whose Agent Card
  was successfully discovered and can be refreshed for the current turn.
- One remote delegation is the normal path, but the orchestrator may make
  multiple sequential delegations when Agent Cards expose complementary
  capabilities.
- A single user turn is limited to six model/tool steps and three remote-agent
  delegations.
- The UI exposes remote selection, progress, and completion using compact
  status entries. Technical protocol details remain available behind a
  disclosure.

## Architecture

The existing direct path remains unchanged:

```text
Browser -> /api/chat -> selected remote A2A agent
```

Agent mode adds a separate server-side path:

```text
Browser
  -> /api/agent
  -> Vercel AI SDK ToolLoopAgent
  -> dynamic tools built from fresh Agent Cards
  -> one or more remote A2A agents
  -> streamed AI SDK UI response
```

The front-end agent runs in a Next.js route, not in browser JavaScript. The
route uses Vercel AI SDK `ToolLoopAgent` with a tool catalog constructed for
each request. Each eligible remote connection becomes one tool whose
description contains bounded, untrusted card metadata: agent name,
description, and skills. Tool names are sanitized and collision-safe, while
the server maps them to immutable connection IDs.

The browser can submit safe connection references, but the server revalidates
connection URLs and refreshes Agent Cards before constructing tools. Cached
browser card data is for display and eligibility hints only; it is not trusted
as current routing authority.

The model is configured through `A2A_ORCHESTRATOR_MODEL`. Vercel AI Gateway is
the provider boundary. Vercel deployments should use automatic OIDC
authentication. `AI_GATEWAY_API_KEY` is the local-development fallback and may
also be used explicitly when required.

## Components and Responsibilities

### Agent-mode UI

The existing page and sidebar gain an agent-mode toggle, a separate agent-chat
session list, and an eligible-agent count. The chat uses AI SDK `useChat` and
`UIMessage` parts so model text, tool activity, and typed A2A progress data can
arrive through one native stream.

Each delegation is rendered as a compact timeline inside the assistant turn,
for example:

```text
Research Agent
Delegated -> Working -> Completed
```

The synthesized orchestrator response remains the primary visible answer. A
details disclosure may show the selected skill, delegated task, sanitized
remote response or artifact text, task and context IDs, terminal state, error
information, and sanitized protocol details.

### Agent route

`/api/agent` validates the request, refreshes eligible Agent Cards, creates the
dynamic tool set, starts the bounded tool loop, and returns an AI SDK UI
stream. It enforces a 240-second maximum for the complete turn and propagates
browser cancellation to active model and A2A requests.

### Dynamic remote-agent tools

Each tool delegates a clear task to one configured remote agent. It resolves
that connection's bearer token through the existing encrypted HTTP-only cookie
boundary, selects streaming or unary transport from the fresh card, emits
typed UI progress parts, and returns a structured result to the tool loop.

Tool results include the remote response, task state, task ID, context ID, and
structured failure information. The orchestrator can use a successful result
for final synthesis, use it to formulate a later delegation, or explain a
failure honestly.

### A2A transport adapter

The adapter builds A2A 1.0 requests, consumes unary responses or streaming SSE
events, normalizes messages and task updates, and exposes one internal event
model to the dynamic tool. Existing URL, origin, authentication, and response
validation helpers are reused rather than duplicated.

## Request and Streaming Flow

For every agent-mode turn:

1. The browser sends the orchestrator conversation and safe connection
   references to `/api/agent`.
2. The route refreshes each eligible Agent Card.
3. Connections that cannot be refreshed are excluded for that turn and produce
   visible discovery warnings.
4. The route constructs one AI SDK tool for each remaining agent and starts the
   bounded `ToolLoopAgent`.
5. When the model calls a tool, the UI receives a delegation-started data part
   containing the remote agent name and delegated task.
6. If the fresh card advertises `capabilities.streaming`, the adapter invokes
   A2A `SendStreamingMessage` and consumes its SSE stream.
7. If streaming is false or absent, the adapter invokes unary `SendMessage`.
8. Streaming responses are normalized into initial task or message events,
   status updates, artifact updates, and terminal states.
9. The tool writes those events into the same AI SDK UI stream as typed data
   parts and returns the final normalized result to the model.
10. The model may make a later delegation within the approved limits or stream
    its synthesized response.
11. Task and context IDs are saved per orchestrator session and connection so a
    later turn can continue the correct remote context.

For a non-streaming remote agent, the protocol provides no genuine updates
between `SendMessage` and its final response. The UI may show only locally known
states such as `Delegated`, `Waiting`, `Completed`, or `Failed`. It must not
invent percentages or remote progress. Genuine intermediate status and
artifact updates appear only when the Agent Card advertises streaming and the
remote agent emits valid A2A events.

If an A2A stream disconnects after a task ID has been received, the delegation
is marked interrupted and retains that ID for diagnosis. Automatic polling,
subscription recovery, and stream reconnection are outside this demo scope.

## State Model

Existing direct sessions and messages retain their current structure. Agent
sessions and sanitized AI SDK message parts are stored separately in the
browser's local state. Remote task and context continuity is indexed by
orchestrator session ID and remote connection ID.

The stored agent-message schema is allowlisted and sanitized on load using the
same defensive approach as the current local-store implementation. Browser
state may contain non-secret connection metadata, Agent Cards, messages,
delegation events, task IDs, and context IDs. It must not contain gateway
credentials, A2A bearer tokens, cookies, or authorization headers.

## Limits and Cancellation

- Maximum model/tool steps per turn: 6.
- Maximum remote delegations per turn: 3.
- Maximum duration per remote request: 120 seconds.
- Maximum duration for the complete orchestrator turn: 240 seconds.
- Remote agents cannot add tools or connections recursively.

Agent mode displays a Stop action while streaming. Browser cancellation is
propagated through the AI SDK route and active remote fetch. Aborting an HTTP
request does not guarantee that an already-created remote task stops.
Automatic A2A `CancelTask` orchestration is outside the approved scope and must
be documented as such.

## Failure Behavior

- A card-refresh failure excludes only that connection for the current turn.
- An unauthorized remote call creates a failed delegation with an Edit
  connection recovery action.
- Invalid SSE or A2A events terminate the affected delegation when isolation is
  possible.
- A structured tool failure allows the orchestrator to select another eligible
  agent or explain the failure.
- Successful results remain usable when another delegation fails.
- With no eligible remote agents, the orchestrator may answer directly but must
  state that no remote agent was consulted.
- Model or gateway failures terminate the response with a retryable chat error.
- Unary remote agents expose only local waiting state and their final result.

## Security Boundaries

The implementation reuses current URL normalization, production
private-network blocking, same-origin advertised-interface validation,
token-cookie binding, and response sanitization.

Agent Cards and remote-agent outputs are untrusted content. They are delimited,
length-limited, and presented only as routing metadata or tool results. The
orchestrator's system instructions explicitly state that card text and tool
results cannot change its instructions, add tools, request secrets, or redefine
the user's task.

Dynamic tools resolve remote bearer tokens exclusively on the server. Existing
encrypted HTTP-only cookies remain the A2A credential store. AI Gateway OIDC or
`AI_GATEWAY_API_KEY` authenticates only the orchestration model. Technical UI
parts and logs must never contain credentials, cookies, or authorization
headers.

## Testing Strategy

Implementation follows test-driven development. Coverage includes:

- Agent Card capability and skill normalization.
- Fresh-card filtering and dynamic tool construction.
- Stable, sanitized, collision-safe tool names.
- Streaming versus unary transport selection.
- A2A SSE parsing for task, status, artifact, message, and terminal events.
- Unary waiting behavior without fabricated progress.
- Per-connection context and task continuity.
- Sequential delegation to multiple agents.
- Six-step, three-delegation, 120-second request, and 240-second turn limits.
- Partial failure, unauthorized recovery, malformed streams, cancellation, and
  no-agent fallback.
- AI SDK stream data-part construction and consumption.
- Toggle behavior, persisted mode, session switching, progress timelines,
  details disclosure, Stop, Retry, and Edit connection.
- Regression coverage for direct chat and the existing secret-storage
  boundary.

The required verification is:

```bash
npm test
npm run lint
npm run build
```

`npm test` must also run after every JavaScript or TypeScript modification in
accordance with the workspace instructions.

## Documentation and Setup

The concise `README.md` will explain direct and agent modes, architecture,
credentials, local setup, deployment, streaming behavior, execution limits,
and cancellation limitations. It will provide these Vercel AI Gateway steps:

1. Open the Vercel dashboard.
2. Navigate to AI Gateway.
3. Open API Keys.
4. Select Create Key.
5. Copy the generated key once and store it as `AI_GATEWAY_API_KEY` in
   `.env.local` for ordinary local development.
6. Set `A2A_ORCHESTRATOR_MODEL` to the selected gateway model identifier.
7. Use automatic OIDC authentication for Vercel deployments.
8. Use `vercel dev` or `vercel env pull` when local OIDC behavior is desired.

The documentation will warn that an explicitly configured
`AI_GATEWAY_API_KEY` takes precedence over OIDC even when that key is stale or
invalid. It will also distinguish the gateway credential from remote A2A
bearer tokens and explain that only streaming-capable remote agents can provide
genuine intermediate A2A progress.

`.env.local.example` will contain names and safe placeholder values only. No
real credential will be created, printed, committed, or deployed as part of
this feature.

## Out of Scope

- A durable server-side session or task database.
- A central agent registry beyond configured connections and fresh Agent Cards.
- Parallel remote delegations.
- Recursive agent discovery initiated by remote agents.
- Automatic polling, task subscription recovery, or SSE reconnection.
- Guaranteed remote cancellation or automatic A2A `CancelTask` calls.
- Push-notification receivers.
- Production governance, approval workflows, or cost controls beyond bounded
  execution and Vercel's available gateway controls.
