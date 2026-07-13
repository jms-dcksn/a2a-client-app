# A2A Client Lifecycle Walkthrough Design

## Purpose

Create a visual, first-principles walkthrough of the `a2a-client` project for a
mixed technical audience. The walkthrough must explain how the browser client,
Next.js server routes, A2A transport, and concrete `a2a-uipath-agent` server work
together from connection setup through a completed chat response.

The walkthrough must distinguish the current implementation from other A2A
transport capabilities. In particular, the current client performs a unary,
blocking JSON-RPC `SendMessage` request. It does not poll, subscribe, or consume
an SSE stream. The remote A2A server does emit task lifecycle events internally,
but the current client sees only the final assembled task response.

## Audience and Teaching Approach

The primary audience is mixed technical readers who need A2A explained from
first principles but also need enough implementation detail to modify or extend
the project.

The document will use progressive depth:

1. Introduce the system and protocol concepts in plain language.
2. Follow one connection and one chat message end to end.
3. Show representative packets at each network boundary.
4. Pair each major step with the load-bearing code that implements it.
5. Compare the current unary JSON-RPC path with HTTP+JSON, streaming,
   subscription, and polling alternatives.
6. Finish with a glossary, code map, and explicitly unplanned future-work
   concept.

## Deliverables

- `WALKTHROUGH.md`: the complete narrative.
- `docs/walkthrough/*.excalidraw`: editable Excalidraw sources.
- `docs/walkthrough/*.svg`: rendered images embedded in the walkthrough.

The diagram set will contain:

1. System context and trust boundaries.
2. Connection setup and Agent Card discovery.
3. End-to-end chat sequence.
4. JSON-RPC and HTTP+JSON message packet anatomy.
5. Remote server task and event lifecycle.
6. Browser, Next.js server, and remote-agent state boundaries.
7. Future client-side chat-agent handoff concept.

## Walkthrough Structure

The document will use this order:

1. System overview.
2. A2A concepts and terminology.
3. Connection setup and secure token handling.
4. Agent Card discovery and interface selection.
5. One complete chat exchange.
6. JSON-RPC packet anatomy.
7. HTTP+JSON packet anatomy and comparison.
8. Remote task and event lifecycle.
9. Blocking wait, streaming, subscription, and polling models.
10. Response parsing and browser state updates.
11. Later turns and A2A context continuity.
12. Failure paths.
13. Future client-side chat-agent handoff concept.
14. Glossary and load-bearing code map.

## Current Lifecycle to Document

The walkthrough will trace these concrete steps:

1. `ChatPane` captures text and invokes `onSend`.
2. `useA2AClient.sendMessage()` creates a browser session, a user message, and a
   pending assistant placeholder.
3. `sendChatMessage()` sends a simplified application request to `/api/chat`.
4. The Next.js route validates the request, normalizes the remote base URL, and
   resolves the bearer token from server configuration or an encrypted
   HTTP-only cookie.
5. The route fetches the public Agent Card and selects the advertised,
   same-origin JSON-RPC interface. If discovery does not return a card, the
   implementation falls back to `/a2a/jsonrpc` for transport-level discovery
   failures, but rejects invalid or cross-origin advertised JSON-RPC URLs.
6. `buildSendMessageRequest()` translates the application message into an A2A
   1.0 JSON-RPC `SendMessage` request.
7. FastAPI middleware authenticates the A2A bearer token, and the A2A SDK
   dispatcher parses and validates the JSON-RPC envelope and `SendMessage`
   parameters.
8. `DefaultRequestHandler` creates the request context, task identity, event
   queue, and task-store interactions used by the executor.
9. `UiPathAgentExecutor.execute()` publishes the initial `Task` in
   `TASK_STATE_SUBMITTED`, starts work, invokes the UiPath-backed agent, publishes
   the final artifact, and completes or fails the task.
10. For this unary request, the A2A handler consumes the task events internally
    and returns a final `SendMessageResponse` containing a `task` or `message`.
11. The JSON-RPC dispatcher wraps that response in `jsonrpc`, `id`, and `result`.
12. `extractAssistantText()` unwraps `result.task`, prefers artifact text, falls
    back through status, history, and message text, and preserves the task and
    context identifiers.
13. The Next.js route maps the A2A result to the app's `ChatMessage` shape.
14. The browser replaces the pending assistant placeholder and saves non-secret
    connection, session, and message state in `localStorage`.
15. A later turn supplies the latest A2A `contextId`, allowing the remote server
    to associate the new A2A message with the same context.

## Transport and Packet Coverage

The walkthrough will explain that both advertised bindings use HTTP as their
network transport. Their difference is how the operation is selected and how
the common A2A models are enveloped.

### JSON-RPC

- Endpoint: `POST /a2a/jsonrpc`.
- Operation: selected by the JSON-RPC `method` field.
- Unary send method: `SendMessage`.
- Streaming send method: `SendStreamingMessage`.
- Request wrapper: `jsonrpc`, `id`, `method`, and `params`.
- Unary response wrapper: `jsonrpc`, the matching `id`, and either `result` or
  `error`.
- A2A task operations such as `GetTask`, `SubscribeToTask`, and `CancelTask` use
  other JSON-RPC method names on the same endpoint.

### HTTP+JSON

- Unary send endpoint: `POST /a2a/rest/message:send`.
- Streaming send endpoint: `POST /a2a/rest/message:stream`.
- Operation: selected by the HTTP method and URL.
- Request body: the A2A `SendMessageRequest` directly, without a JSON-RPC
  wrapper.
- Unary response body: an A2A `SendMessageResponse` directly, containing a
  `task` or `message`.
- Task lookup: `GET /a2a/rest/tasks/{taskId}`.
- Task subscription: `GET` or `POST /a2a/rest/tasks/{taskId}:subscribe`.
- Cancellation: `POST /a2a/rest/tasks/{taskId}:cancel`.

### Shared A2A Models

Both bindings carry the same logical protocol objects: `Message`, `Part`,
`Task`, `TaskStatus`, `Artifact`, task history, task ID, and context ID. The
packet diagram will show the shared core message nested inside each binding's
different outer shape.

Both current server bindings expect A2A protocol version 1.0. Examples will show
`Content-Type: application/json`, `A2A-Version: 1.0`, and the bearer
`Authorization` header on protected A2A routes. Agent Card discovery remains a
public HTTP `GET`.

## Waiting and Delivery Models

The walkthrough will compare four models:

1. **Current unary request:** the Next.js route holds one `fetch` open for up to
   60 seconds. The A2A server processes its internal event queue and returns one
   completed response. There is no browser polling or streaming.
2. **Streaming send:** JSON-RPC `SendStreamingMessage` or HTTP+JSON
   `/message:stream` returns server-sent events as task updates occur.
3. **Task subscription:** a client attaches to an existing task's event stream
   using `SubscribeToTask` or `/tasks/{id}:subscribe`.
4. **Polling:** a client repeatedly invokes `GetTask` or
   `GET /tasks/{id}` until the task reaches a terminal state.

Only the first model is implemented in `a2a-client`. The others will be labeled
as available protocol or server capabilities and possible future client work.

## Code References

Every major stage will pair a plain-language explanation with a short,
representative excerpt and a link to its source file. The load-bearing sources
are:

- `src/components/ChatPane.tsx`
- `src/hooks/useA2AClient.ts`
- `src/lib/client/api.ts`
- `src/app/api/connections/route.ts`
- `src/app/api/agent-card/route.ts`
- `src/app/api/chat/route.ts`
- `src/lib/a2a/protocol.ts`
- `src/lib/server/http.ts`
- `src/lib/server/token-cookies.ts`
- `src/lib/local-store.ts`
- `../a2a-uipath-agent/server.py`

The sibling server is the concrete remote-agent implementation used for the
server half of the lifecycle. The walkthrough will not imply that every A2A
server must use FastAPI, the Python SDK, LangGraph, LangChain, UiPath, or MCP.

## Visual Language

The diagrams will use a consistent visual system:

- Blue: browser UI.
- Violet: Next.js server boundary.
- Orange: A2A protocol and remote A2A server.
- Green: UiPath agent, model, and MCP services.
- Red: secret and authentication boundaries.
- Solid arrows: current synchronous request path.
- Dashed arrows: supported but unused streaming, subscription, or polling
  paths.
- Gray dashed boundary: conceptual future architecture that is not specified or
  approved.

Each diagram will include a legend when the meaning is not self-evident. Labels
will favor plain language, with protocol terms included where readers need them.

## State and Security Boundaries

The walkthrough will make these boundaries explicit:

- Browser-readable state contains connection metadata, discovered Agent Cards,
  sessions, messages, task IDs, and context IDs.
- User-entered bearer tokens are sealed into HTTP-only cookies and are not
  returned in browser-readable connection state.
- The Next.js route is the credential-bearing proxy that attaches the A2A
  bearer token to remote requests.
- The remote A2A bearer token is distinct from the remote server's UiPath OAuth
  access token.
- The remote server obtains and caches its UiPath access token and uses it for
  the UiPath-hosted model and MCP connection.
- The Agent Card stays public so capability and interface discovery can happen
  before authenticated message sending.

## Failure Paths

The walkthrough will show where and how these failures surface:

- Invalid connection URL or production private-network target.
- Agent Card discovery timeout, non-success status, or invalid JSON.
- Unsupported or cross-origin advertised JSON-RPC interface.
- Missing or rejected A2A bearer token.
- Next.js-to-agent timeout.
- Non-success HTTP transport response.
- JSON-RPC `error` response.
- A2A response without usable assistant text.
- Remote executor failure represented as a failed task status message.

It will distinguish HTTP transport failures from JSON-RPC protocol errors and
from A2A task failures.

## Future Work: Client-Side Chat Agent

The walkthrough will include a concept diagram for a chat agent that lives in
the client application and delegates work to remote agents over A2A. This is
future work only. It is not a feature specification or implementation plan.

The conceptual flow is:

1. The user sends a request to the client chat agent.
2. The client agent inspects known Agent Cards and selects an appropriate remote
   agent.
3. The client agent delegates work through an A2A binding.
4. It tracks remote task and context identifiers and waits using an as-yet
   unselected delivery model.
5. It interprets returned messages and artifacts.
6. It synthesizes a transparent user-facing response.

The likely security boundary is a server-side agent hosted behind the Next.js
application rather than an agent running entirely in browser JavaScript. The
walkthrough will identify this as a preliminary direction, not an approved
decision.

Open design questions will include framework and model choice, agent discovery
and trust, binding and waiting model, concurrent task tracking, multi-agent
routing, cancellation and approvals, credential scope, partial failure, and
delegation transparency.

## Verification

Before completion:

- Render every Excalidraw source to SVG and verify the images visually.
- Confirm every Excalidraw source remains editable.
- Confirm every embedded image and local source link resolves.
- Compare packet examples with the installed A2A SDK 1.1.0 routes and models.
- Compare every code excerpt with the current source.
- Scan the walkthrough and diagram sources for secrets or deployed hostnames
  that should not be published.
- Run Markdown and repository checks that apply to documentation-only changes.
- Run `npm test` if any JavaScript or TypeScript file is modified.

## Out of Scope

- Implementing HTTP+JSON, SSE streaming, subscription, or polling in the
  current client.
- Implementing the future client-side chat agent.
- Changing the A2A server or its task behavior.
- Deploying either project.
- Production hardening beyond accurately explaining the existing security and
  runtime boundaries.
