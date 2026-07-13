# A2A client lifecycle: from connection to completed task

This walkthrough is for readers who may know web applications, agents, or APIs, but not necessarily all three. It follows the code that is running in this repository, then separates that implementation from other capabilities exposed by the A2A server and from possible future work.

> **Current behavior in one sentence:** The current client sends one unary JSON-RPC `SendMessage` request and waits for one final response. It does not poll or consume an event stream. The remote server uses an event queue internally to build the final A2A task returned to the client.

That distinction explains most of the lifecycle: events exist inside the remote server, but the current browser sees a pending placeholder followed by one completed application response.

## 1. The system at a glance

![A2A client system context and trust boundaries](docs/walkthrough/01-system-context.svg)

There are four execution and trust zones:

1. **Browser:** renders the chat, holds safe connection and conversation state, and calls same-origin Next.js routes.
2. **Next.js server:** holds or resolves credentials, performs discovery, validates the selected endpoint, creates A2A packets, and translates the remote response into the browser's `ChatMessage` shape.
3. **Remote A2A server:** publishes an Agent Card, authenticates A2A calls, dispatches protocol operations, owns task state and internal event queues, and invokes its executor.
4. **UiPath services:** supply the model, MCP tools, and OAuth access used by the remote executor. These are downstream of A2A; the browser never calls them directly.

The solid route in the diagram is implemented today. Dashed routes show protocol or server capabilities that this client does not use.

### Vocabulary used throughout

| Term | Plain-language meaning |
|---|---|
| **Agent Card** | Public JSON describing an agent: its name, skills, capabilities, protocol version, and callable interfaces. It is the agent equivalent of a business card plus connection instructions. |
| **Binding** | A mapping from the shared A2A data model and operations onto a transport format. This server offers JSON-RPC and HTTP+JSON bindings, both over HTTP. |
| **JSON-RPC** | A JSON envelope with `jsonrpc`, a request `id`, a `method`, and `params`. A response correlates with the same `id` and contains either `result` or `error`. |
| **HTTP+JSON** | A binding where the HTTP method and URL select the operation and the body contains the A2A data directly, without a JSON-RPC envelope. |
| **Message** | One A2A conversational unit with a `messageId`, role, parts, and optionally a `contextId` or task reference. |
| **Part** | One typed piece of message or artifact content. This implementation sends and reads text parts such as `{ "text": "..." }`. |
| **Task** | The A2A record of work created or updated for a message. It has an ID, context, status, history, and possibly artifacts. This concrete server uses `InMemoryTaskStore`, so its records are not restart-durable. |
| **Task state** | The lifecycle position of a task, such as submitted, working, completed, failed, or canceled. |
| **Artifact** | Output produced by the task. Here, the remote executor emits a named `response` artifact containing one text part. |
| **Task ID** | Identifies one remote unit of work. It is not the JSON-RPC request ID and not the browser session ID. |
| **Context ID** | Groups related A2A messages/tasks into a continuing remote conversation. The client reuses it on later turns. |
| **SSE** | Server-Sent Events: an HTTP response kept open so the server can deliver a sequence of events. The current client does not consume SSE. |
| **Polling** | Repeatedly requesting a task snapshot until it reaches a terminal state. The current client does not poll. |
| **Subscription** | Attaching an event stream to an already-created task. The server supports this; the current client does not use it. |
| **Unary call** | One request that produces one final response, even if the server performs asynchronous work internally. This is the current client's wait model. |

## 2. Connecting and discovering an agent

![Connection setup and Agent Card discovery](docs/walkthrough/02-connection-discovery.svg)

Connection setup is deliberately split into two same-origin calls. First, the browser saves connection metadata and lets Next.js seal any token. Second, it asks Next.js to fetch and normalize the public Agent Card.

### 2.1 Browser orchestration

[`saveConnectionAndDiscover()`](src/hooks/useA2AClient.ts) first saves the connection, then performs discovery:

```ts
connection = await saveConnection(input);
dispatch({ type: "connection.saved", connection });

const checkedAt = new Date().toISOString();
const { agentCard, rawAgentCard } = await fetchAgentCard(connection);
dispatch({
  type: "agent-card.saved",
  connectionId: connection.id,
  agentCard,
  rawAgentCard,
  checkedAt,
});
```

- **What it carries:** the first call carries the user-entered `ConnectionInput`, including the token when supplied, from the browser form through the browser request to Next.js; the discovery call carries only the returned safe `ConnectionMetadata`.
- **What it deliberately omits:** Next.js does not echo the plaintext token. The reducer receives only safe metadata, so the token is not retained in React state or `localStorage`. A discovery failure does not delete the saved connection; it marks discovery failed.
- **Why it matters:** a connection can remain configured while its remote availability changes, and secrets do not enter ordinary React state.

### 2.2 Saving safe metadata and sealing the token

The [`POST()` connection handler](src/app/api/connections/route.ts) normalizes the URL, creates safe metadata, and stores the token separately:

```ts
const token = body.bearerToken?.trim();
const normalizedBaseUrl = normalizeBaseUrl(body.baseUrl);
const connection = safeConnection({
  id: body.id,
  name: body.name,
  baseUrl: normalizedBaseUrl,
  authMode: isBearer ? "bearer" : "none",
  hasToken,
});

if (token) {
  await saveConnectionToken(connection.id, token, connection.baseUrl);
}
return NextResponse.json({ connection });
```

- **What it carries:** name, normalized base URL, auth mode, timestamps, ID, discovery status, and the boolean `hasToken`.
- **What it deliberately omits:** `safeConnection()` has no bearer-token field, so the response cannot echo the plaintext credential.
- **Why it matters:** browser code can render and persist the connection without gaining access to the credential used for server-to-server A2A calls.

[`saveConnectionToken()` and `readConnectionToken()`](src/lib/server/token-cookies.ts) bind the sealed value to both a connection ID and base URL:

```ts
const payload: TokenCookiePayload = { token, baseUrl };
const sealed = await sealToken(JSON.stringify(payload), requireCookieSecret());
cookieStore.set(getConnectionTokenCookieName(connectionId), sealed, {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: ONE_WEEK_SECONDS,
});

// During a later read:
if (payload.baseUrl !== expectedBaseUrl) return undefined;
return payload.token;
```

- **What it carries:** the sealed payload contains the token and its expected base URL; cookie attributes make it HTTP-only, same-site lax, production-secure, and valid for at most seven days.
- **What it deliberately omits:** browser JavaScript cannot read an HTTP-only cookie, and a cookie saved for one base URL is not accepted for another.
- **Why it matters:** changing a connection target cannot silently redirect the stored bearer token to a different origin.

### 2.3 Public Agent Card retrieval

The [`POST()` Agent Card handler](src/app/api/agent-card/route.ts) turns the connection base URL into the standard discovery URL:

```ts
const baseUrl = normalizeBaseUrl(body.connection.baseUrl);
const response = await fetch(`${baseUrl}/.well-known/agent-card.json`, {
  method: "GET",
  signal: AbortSignal.timeout(15000),
});

if (!response.ok) {
  return jsonError("DISCOVERY_FAILED", `... HTTP ${response.status}`, 502);
}
const rawAgentCard = await response.json();
const agentCard = normalizeAgentCard(rawAgentCard);
return NextResponse.json({ agentCard, rawAgentCard });
```

- **What it carries:** a public `GET` with a 15-second timeout; the successful application response carries both the raw JSON object and a normalized summary.
- **What it deliberately omits:** this discovery request does not attach the saved A2A bearer token. It also rejects non-object JSON.
- **Why it matters:** the Agent Card is intentionally discoverable before an authenticated operation. Timeout, non-success status, malformed JSON, and invalid base URLs are reported at the discovery boundary.

### 2.4 Raw card versus normalized card

The raw card preserves fields the UI does not yet understand. [`normalizeAgentCard()`](src/lib/a2a/protocol.ts) derives a stable view and identifies both advertised bindings:

```ts
for (const item of interfaces) {
  const binding = readString(interfaceRecord, [
    "protocolBinding", "protocol_binding",
  ])?.toLowerCase();
  const url = readString(interfaceRecord, ["url"]);

  if (!jsonRpcUrl && binding?.includes("jsonrpc")) jsonRpcUrl = url;
  if (!httpJsonUrl &&
      (binding?.includes("http+json") || binding === "http")) {
    httpJsonUrl = url;
  }
}
```

- **What it carries:** normalized name, description, provider, version, skills, JSON-RPC URL, and HTTP+JSON URL.
- **What it deliberately omits:** unknown extensions and other card fields are not copied into `AgentCardSummary`; they remain available in `rawAgentCard`.
- **Why it matters:** UI code gets a small predictable shape without destroying the original protocol document.

For chat, [`selectJsonRpcUrl()`](src/lib/a2a/protocol.ts) is decisive:

```ts
export function selectJsonRpcUrl(card: AgentCardSummary): string {
  if (card.jsonRpcUrl) return card.jsonRpcUrl;
  throw new A2AClientError(
    "No JSON-RPC interface found for this agent",
    "UNSUPPORTED_PROTOCOL",
    502,
  );
}
```

- **What it carries:** exactly one selected JSON-RPC endpoint.
- **What it deliberately omits:** there is no fallback to the advertised HTTP+JSON interface in the current client.
- **Why it matters:** discovering HTTP+JSON support is not the same as implementing it.

### 2.5 State and credential boundaries

![Client state and credential boundaries](docs/walkthrough/06-state-security.svg)

Three credentials/state categories must not be confused:

- Browser-readable `localStorage` contains safe metadata, raw and normalized Agent Cards, sessions, messages, and returned A2A task/context IDs.
- Next.js can read the sealed A2A bearer cookie and may resolve a configured default token. It adds that token only to the outbound remote A2A request.
- When `A2A_BEARER_TOKEN` is configured, the remote server compares the caller's A2A bearer token against it. When it is absent, the server logs a warning and leaves its A2A interfaces public. Separately, the remote server may cache and refresh a UiPath OAuth access token for the model and MCP service when external-app credentials are configured.

When remote bearer enforcement is enabled, the A2A bearer token authenticates **client to remote agent**. The UiPath OAuth token authenticates **remote agent to UiPath services**. They serve different hops and never need to be the same value.

URL checks add another boundary. Production URL normalization rejects private-network hosts, and `/api/chat` accepts a discovered JSON-RPC URL only when its origin matches the configured connection base URL. Discovery therefore cannot redirect a credential-bearing call to a different origin.

## 3. One complete chat in the current client

![Current unary A2A chat sequence](docs/walkthrough/03-chat-sequence.svg)

The diagram's numbered path can be read as four nested conversations:

1. React UI to the client hook.
2. Browser to same-origin Next.js using an application-local packet.
3. Next.js to the remote server using an A2A JSON-RPC packet.
4. The remote handler to its executor using an internal event queue.

### 3.1 Capture the browser input

[`ChatPane.submit()`](src/components/ChatPane.tsx) trims the draft, clears it, and awaits the callback:

```ts
async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const text = draft.trim();
  if (!text) return;

  setDraft("");
  await onSend(text);
}
```

The hook's [`sendMessage()`](src/hooks/useA2AClient.ts) creates a local session if needed, adds the user's message, and immediately adds an empty assistant placeholder with `status: "pending"`:

```ts
dispatch({ type: "message.added", message: userMessage });
dispatch({ type: "message.added", message: pendingAssistant });

const contextId = findLatestContextId(state.messages, session.id);
const assistant = await sendChatMessage({
  connection: selectedConnection,
  sessionId: session.id,
  message: text,
  contextId,
});
dispatch({
  type: "message.updated",
  message: { ...assistant, id: pendingAssistant.id },
});
```

This is why the interface says `Waiting for agent...`: it is local optimistic state, not a status event received from the remote server.

### 3.2 The browser-to-Next.js application packet

[`sendChatMessage()`](src/lib/client/api.ts) simply posts JSON and reads `{ message: ChatMessage }`:

```ts
await fetch("/api/chat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(input),
});
```

A representative body is:

```json
{
  "connection": {
    "id": "connection-local-id",
    "name": "Research agent",
    "baseUrl": "https://agent.example.test",
    "authMode": "bearer",
    "hasToken": true,
    "createdAt": "2026-07-13T15:00:00.000Z",
    "updatedAt": "2026-07-13T15:00:00.000Z"
  },
  "sessionId": "browser-session-id",
  "message": "Summarize the latest research",
  "contextId": "remote-context-id-from-an-earlier-turn"
}
```

This is an **application-local packet**, not an A2A protocol message. `sessionId` belongs to this browser app. The remote server does not use it.

### 3.3 Next.js resolves the protected remote call

The [`/api/chat` handler](src/app/api/chat/route.ts) performs these operations in order:

1. Parse the application packet and require non-empty message text.
2. Normalize the connection base URL.
3. Resolve the A2A bearer token from the base-URL-bound cookie or matching default configuration.
4. Re-fetch the Agent Card with a 15-second timeout.
5. Select the JSON-RPC interface and require its origin to match the base URL.
6. Fall back to `{baseUrl}/a2a/jsonrpc` when discovery has an ordinary network/parse failure or non-success HTTP response. An explicitly unsupported card or disallowed origin remains an error.
7. Send the JSON-RPC packet with a 60-second timeout and protocol headers.

The load-bearing request is:

```ts
const a2aResponse = await fetch(jsonRpcUrl, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "A2A-Version": "1.0",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(buildSendMessageRequest({
    text: body.message,
    contextId: body.contextId,
  })),
  signal: AbortSignal.timeout(60000),
});
```

The bearer token is added here, on the server-to-server hop, never to the browser's JSON packet.

### 3.4 One request stays open

After the remote server authenticates and dispatches `SendMessage`, its SDK creates a request context and event queue, starts the executor, consumes the internal events, and aggregates them into a final task. Next.js is awaiting the same `fetch` throughout.

> From the outbound `fetch` until the JSON-RPC response returns, one HTTP request remains open. The current client does not poll, does not consume SSE, and does not subscribe to the task.

On success, Next.js returns another application-local packet:

```json
{
  "message": {
    "id": "new-server-generated-message-id",
    "sessionId": "browser-session-id",
    "role": "assistant",
    "content": "The remote agent's extracted text",
    "status": "sent",
    "createdAt": "2026-07-13T15:00:04.000Z",
    "a2aTaskId": "remote-task-id",
    "a2aContextId": "remote-context-id"
  }
}
```

The hook replaces the pending placeholder while retaining its local UI ID. A React effect then sanitizes and writes the new state to `localStorage`.

### 3.5 Two conversation identifiers exist at once

| Identifier | Owner | Purpose | Sent to remote A2A server? |
|---|---|---|---|
| `sessionId` | Browser application | Groups messages into one UI chat and selects visible history. | No. It ends at `/api/chat`. |
| `contextId` / `a2aContextId` | A2A protocol | Tells the remote agent that a later message belongs to the same remote conversation. | Yes, when a previous response supplied it. |

They usually move together, but they are not interchangeable. The client finds the latest `a2aContextId` in the selected browser session and places it into the next A2A message. A new browser session begins without one.

## 4. Transport bindings and packet anatomy

![JSON-RPC and HTTP plus JSON packet anatomy](docs/walkthrough/04-packet-anatomy.svg)

Both advertised interfaces use HTTP and JSON. The difference is where the operation and correlation envelope live. The logical `message`, `task`, `status`, `history`, and `artifact` models are shared.

### 4.1 Current JSON-RPC `SendMessage`

Endpoint and headers:

```http
POST /a2a/jsonrpc
Content-Type: application/json
A2A-Version: 1.0
Authorization: Bearer <redacted>   # only when configured
```

Complete representative request:

```json
{
  "jsonrpc": "2.0",
  "id": "request-1",
  "method": "SendMessage",
  "params": {
    "message": {
      "messageId": "message-1",
      "contextId": "context-1",
      "role": "ROLE_USER",
      "parts": [
        { "text": "Find recent UiPath news" }
      ]
    }
  }
}
```

Representative response envelope:

```json
{
  "jsonrpc": "2.0",
  "id": "request-1",
  "result": {
    "task": {
      "id": "task-1",
      "contextId": "context-1",
      "status": { "state": "TASK_STATE_COMPLETED" },
      "history": [],
      "artifacts": []
    }
  }
}
```

A JSON-RPC protocol failure instead uses an `error` member, often over HTTP 200:

```json
{
  "jsonrpc": "2.0",
  "id": "request-1",
  "error": {
    "code": -32602,
    "message": "Invalid parameters"
  }
}
```

The current [`buildSendMessageRequest()` packet builder](src/lib/a2a/protocol.ts) is short enough to show exactly:

```ts
export function buildSendMessageRequest(input: {
  text: string;
  requestId?: string;
  messageId?: string;
  contextId?: string;
}): A2AJsonRpcRequest {
  return {
    jsonrpc: "2.0",
    id: input.requestId || crypto.randomUUID(),
    method: "SendMessage",
    params: {
      message: {
        messageId: input.messageId || crypto.randomUUID(),
        ...(input.contextId ? { contextId: input.contextId } : {}),
        role: "ROLE_USER",
        parts: [{ text: input.text }],
      },
    },
  };
}
```

The three IDs answer different questions:

- JSON-RPC request `id`: which response corresponds to this RPC call?
- A2A `messageId`: which conversational message is this?
- A2A `contextId`: which continuing remote conversation does it belong to? It is omitted on the first turn.

The remote task ID is created or assigned on the remote side and arrives in the response; the client does not put it into this new-message request.

### 4.2 Equivalent HTTP+JSON `message:send`

The concrete server also advertises `/a2a/rest`. For HTTP+JSON, the operation suffix is part of the endpoint:

```http
POST /a2a/rest/message:send
Content-Type: application/json
A2A-Version: 1.0
Authorization: Bearer <redacted>   # only when configured
```

Complete representative request:

```json
{
  "message": {
    "messageId": "message-1",
    "contextId": "context-1",
    "role": "ROLE_USER",
    "parts": [
      { "text": "Find recent UiPath news" }
    ]
  }
}
```

Representative HTTP+JSON response:

```json
{
  "task": {
    "id": "task-1",
    "contextId": "context-1",
    "status": { "state": "TASK_STATE_COMPLETED" },
    "history": [],
    "artifacts": []
  }
}
```

There is no `jsonrpc`, RPC `id`, `method`, `params`, or `result` wrapper. An HTTP+JSON protocol error is expressed through a non-success HTTP status plus an error body such as:

```json
{
  "error": {
    "code": 400,
    "status": "INVALID_ARGUMENT",
    "message": "Invalid parameters"
  }
}
```

The numeric code and textual status are fields in the nested error body; the HTTP status remains part of the error contract.

### 4.3 Binding comparison

| Concern | JSON-RPC binding | HTTP+JSON binding | Current client |
|---|---|---|---|
| Operation selection | `method` in a JSON-RPC envelope | HTTP method plus URL suffix/path | JSON-RPC `SendMessage` only |
| Unary send | `POST /a2a/jsonrpc`, method `SendMessage` | `POST /a2a/rest/message:send` | Implemented only on JSON-RPC |
| Request body | `jsonrpc`, RPC `id`, `method`, `params.message` | Direct `message` wrapper | Builds JSON-RPC envelope |
| Success response | Same RPC `id`, `result.task` or `result.message` | Direct `task` or `message` wrapper | Parser accepts wrapped task/message forms |
| Protocol errors | JSON-RPC `error` object; HTTP may still be 200 | HTTP error status plus REST error body | Converts JSON-RPC `error.message` to `INVALID_RESPONSE` |
| Streaming send | Method `SendStreamingMessage`; SSE response | `POST /a2a/rest/message:stream`; SSE response | Not implemented |
| Task lookup | Method `GetTask` | `GET /a2a/rest/tasks/{id}` | Not implemented |
| Existing-task subscription | Method `SubscribeToTask`; SSE | `GET` or `POST /a2a/rest/tasks/{id}:subscribe`; SSE | Not implemented |
| Cancellation | Method `CancelTask` | `POST /a2a/rest/tasks/{id}:cancel` | Not implemented |

The concrete remote server registers both bindings against the same `DefaultRequestHandler`, so choosing a binding changes network framing and routing, not the executor's core task semantics.

## 5. How the remote server creates and finishes a task

![Remote task events and delivery models](docs/walkthrough/05-task-events.svg)

### 5.1 Route registration converges on one handler

[`build_app()`](../a2a-uipath-agent/server.py) wires one executor and in-memory task store into the SDK handler, then exposes the public card and both A2A bindings:

```py
request_handler = DefaultRequestHandler(
    agent_executor=UiPathAgentExecutor(),
    task_store=InMemoryTaskStore(),
    agent_card=agent_card,
)

add_a2a_routes_to_fastapi(
    app,
    agent_card_routes=create_agent_card_routes(agent_card=agent_card),
    jsonrpc_routes=create_jsonrpc_routes(
        request_handler=request_handler, rpc_url="/a2a/jsonrpc"
    ),
    rest_routes=create_rest_routes(
        request_handler=request_handler, path_prefix="/a2a/rest"
    ),
)
```

When `A2A_BEARER_TOKEN` is configured, the bearer middleware protects `/a2a/jsonrpc` and `/a2a/rest...`; it does not protect the public Agent Card path. If the variable is absent, `add_a2a_bearer_auth()` logs a warning and installs no enforcement middleware, leaving both A2A interfaces public. The SDK parses the selected binding into the same protocol request type before calling the handler.

### 5.2 The executor emits an ordered internal event sequence

[`UiPathAgentExecutor.execute()`](../a2a-uipath-agent/server.py) receives a `RequestContext` and an `EventQueue`. This executor explicitly begins its sequence by emitting the submitted `Task` itself:

```py
await event_queue.enqueue_event(
    Task(
        id=task_id,
        context_id=context_id,
        status=TaskStatus(state=TaskState.TASK_STATE_SUBMITTED),
        history=[context.message] if context.message else [],
    )
)

updater = TaskUpdater(
    event_queue=event_queue,
    task_id=task_id,
    context_id=context_id,
)
await updater.start_work()
```

This is the concrete executor's chosen, easy-to-follow event sequence: submitted task, working status, artifact, then terminal status. `start_work()` emits the working-state update. It is not a general SDK requirement that every executor manually enqueue the initial `Task`; the SDK's task manager/aggregator can synthesize a task when a status or artifact event arrives first.

Next, the [executor](../a2a-uipath-agent/server.py) extracts text and waits for the UiPath-backed agent:

```py
user_input = context.get_user_input()
result = await self.agent_runner(user_input)

await updater.add_artifact(
    parts=[Part(text=result)], name="response", last_chunk=True
)
await updater.complete()
```

The agent runner may acquire or refresh a separate UiPath OAuth access token, connect to the configured MCP endpoint, call the model/tool agent, and return final text. Only then does the executor emit an artifact followed by completed status.

If invocation throws, the [executor's failure branch](../a2a-uipath-agent/server.py) emits failed status with an agent-authored message and returns:

```py
await updater.failed(
    message=updater.new_agent_message(
        parts=[Part(text="UiPath agent failed while processing the request: ...")]
    )
)
```

No successful artifact is emitted on that branch.

### 5.3 Who waits, and where?

For unary `SendMessage`, the SDK starts the executor as an asynchronous producer and consumes its queue with a result aggregator. The task store records the assembled task state. With the default blocking configuration used by this client, the handler waits until aggregation yields a final `Task` or `Message`, and the JSON-RPC dispatcher wraps that in `SendMessageResponse`.

The layers therefore wait differently:

- The remote executor awaits its downstream UiPath agent call.
- The remote unary handler awaits internal queue aggregation.
- The Next.js route awaits one remote HTTP `fetch`, capped at 60 seconds.
- The browser awaits one `/api/chat` call while displaying a local pending message.

The queue is not a network stream to this client. It is an implementation mechanism inside the remote A2A server.

### 5.4 Other delivery models the server/protocol can support

The installed SDK and concrete server expose more than the client uses:

- **Streaming send:** `SendStreamingMessage` or `POST /a2a/rest/message:stream` starts work and delivers task/status/artifact events through SSE.
- **Subscription:** `SubscribeToTask` or `/a2a/rest/tasks/{id}:subscribe` attaches SSE to an existing task. The handler first finds its task snapshot in the task store, then taps the live queue for subsequent events.
- **Polling:** `GetTask` or `GET /a2a/rest/tasks/{id}` returns a snapshot. A polling client would repeat this until terminal state.
- **Cancellation:** the registered task-cancel operation asks the executor/handler to cancel non-terminal work.

These are alternative client interaction patterns, not extra steps after the current unary call. This repository's browser and Next.js client implement none of them.

## 6. The final response and browser state

Here is a representative final packet returned by the concrete JSON-RPC route:

```json
{
  "jsonrpc": "2.0",
  "id": "request-1",
  "result": {
    "task": {
      "id": "task-1",
      "contextId": "context-1",
      "status": {
        "state": "TASK_STATE_COMPLETED"
      },
      "history": [
        {
          "messageId": "message-1",
          "role": "ROLE_USER",
          "parts": [{ "text": "Find recent UiPath news" }]
        }
      ],
      "artifacts": [
        {
          "name": "response",
          "parts": [{ "text": "Here is the completed answer." }]
        }
      ]
    }
  }
}
```

### 6.1 Text extraction precedence

[`extractAssistantText()`](src/lib/a2a/protocol.ts) first rejects a top-level JSON-RPC `error.message`. It then chooses `result.task`, `result.message`, or the result itself and records its task/context IDs. Text is selected in this exact order:

1. The most recent non-empty artifact, scanning artifacts from last to first.
2. `status.message.parts`.
3. The last non-empty text found in `history`.
4. Direct message/result `parts`.
5. Otherwise throw `INVALID_RESPONSE` because no assistant text exists.

The important core is:

```ts
const result = asRecord(root.result ?? response);
const task = asRecord(result.task);
const message = asRecord(result.message);
const payload = Object.keys(task).length > 0
  ? task
  : Object.keys(message).length > 0
    ? message
    : result;

for (let index = artifacts.length - 1; index >= 0; index -= 1) {
  const artifactText = collectTextParts(artifacts[index]).join("\n").trim();
  if (artifactText) {
    return buildAssistantTextResult(artifactText, taskId, contextId);
  }
}
```

This precedence lets a failed task's `status.message` surface when there is no artifact. The normalizer does **not** inspect the task state and does not independently label a task successful or failed. If a packet contains both an artifact and a failure status message, artifact text wins.

### 6.2 Mapping remote identity into local state

The [`/api/chat` handler](src/app/api/chat/route.ts) maps normalized identifiers onto the local message:

```ts
{
  role: "assistant",
  content: normalized.text,
  status: "sent",
  a2aTaskId: normalized.taskId,
  a2aContextId: normalized.contextId,
}
```

The [client hook](src/hooks/useA2AClient.ts) updates the existing pending assistant bubble with this data. [`saveClientState()` and `sanitizeClientState()`](src/lib/local-store.ts) filter the entire state before serialization, retaining only known connection, card, session, and message fields. Plaintext bearer tokens are not part of any accepted client-state type.

On a later turn in the same browser session, [`findLatestContextId()`](src/hooks/useA2AClient.ts) selects the most recent message carrying `a2aContextId`. The next A2A message reuses that context. The current [packet builder](src/lib/a2a/protocol.ts) has no `taskId` field and always omits one, so the remote handler assigns a distinct task for every turn; context continuity does not mean task reuse. Each turn also receives a new JSON-RPC request ID and message ID.

### 6.3 Failure layers

| Layer | Client code | What happens |
|---|---|---|
| Input or URL validation | `INVALID_REQUEST` | Missing/invalid JSON, blank message/name/base URL, invalid URL scheme, or disallowed URL fails before a remote operation. |
| Agent Card discovery | `DISCOVERY_FAILED` or `TIMEOUT` | Explicit discovery route failures are reported; chat discovery may use the conventional JSON-RPC path for ordinary discovery failures, but rejects a disallowed origin or an explicitly unsupported card. |
| Advertised binding selection | `UNSUPPORTED_PROTOCOL` | A successfully parsed Agent Card that advertises no JSON-RPC interface is rejected; this client does not switch to its HTTP+JSON interface. |
| Credential resolution/authentication | `MISSING_TOKEN` or `UNAUTHORIZED` | A bearer connection has no server-readable token, or the remote endpoint returns HTTP 401. |
| Remote HTTP transport or unreadable JSON | `NETWORK` | A non-401, non-success remote HTTP response, ordinary fetch exception, or malformed JSON in an HTTP-success response falls through the route's generic catch and is translated to the local error envelope. |
| Parsed JSON-RPC error or parsed unusable packet | `INVALID_RESPONSE` | A successfully parsed top-level JSON-RPC `error.message`, or a parsed success-shaped packet with no usable assistant text, is rejected. |
| Next.js or remote timeout | `TIMEOUT` | Discovery is capped at 15 seconds; the A2A send is capped at 60 seconds. |
| Remote A2A task failure | Usually returned as normalized text | The executor emits a failed task with `status.message`. It can arrive inside a successful HTTP and JSON-RPC response; the parser can surface the message but does not inspect task state. |

HTTP success means only that a transport response arrived. For JSON-RPC, an HTTP 200 can still contain `error`; if its body is malformed JSON instead, the current route reports `NETWORK`, not `INVALID_RESPONSE`. Conversely, a remote task can be `TASK_STATE_FAILED` inside `result.task` while the HTTP and JSON-RPC envelopes are successful. The current normalizer extracts useful text but cannot infer business success from HTTP status alone.

In the browser, any thrown application error replaces the pending assistant bubble with `status: "failed"`, its message, and its error code. Credential failures additionally enable the UI's **Edit connection** action.

## 7. Future work: a client-side chat agent that delegates

![Unplanned future client-agent handoff concept](docs/walkthrough/07-future-handoff.svg)

This section is **Future work**. The feature is not specified and not planned. The diagram is a non-normative prompt for later design, not a proposed implementation contract.

A possible client chat agent could act as an orchestrator:

1. Accept a user's higher-level goal.
2. Read a registry of already-discovered Agent Cards.
3. Select one or more remote agents based on declared skills and capabilities.
4. Delegate work over A2A while tracking task and context IDs.
5. Receive messages or artifacts and decide whether more delegation is needed.
6. Synthesize a transparent answer that tells the user what was delegated and to whom.

Even a preliminary placement on the Next.js server is unapproved. Before implementation, the project would need explicit decisions about:

- agent framework and runtime;
- routing policy, confidence, and user overrides;
- unary waiting, streaming, subscription, polling, and recovery behavior;
- credential ownership and per-agent authorization;
- context/task persistence and retention;
- cancellation, retry, timeout, and partial-result semantics;
- prompt-injection and untrusted Agent Card/output handling;
- auditability, delegation disclosure, and observability;
- multi-agent loops, budgets, and termination conditions.

None of these choices should be inferred from the current single-agent chat client.

## 8. Code map

| File | Load-bearing responsibility |
|---|---|
| [`src/components/ChatPane.tsx`](src/components/ChatPane.tsx) | Captures trimmed input, shows pending/sent/failed messages, and exposes retry or credential editing. |
| [`src/hooks/useA2AClient.ts`](src/hooks/useA2AClient.ts) | Orchestrates connection discovery, browser sessions, pending placeholders, remote context reuse, retries, reducer updates, and persistence. |
| [`src/lib/client/api.ts`](src/lib/client/api.ts) | Defines same-origin browser fetches and translates local API error envelopes into `ApiClientError`. |
| [`src/app/api/connections/route.ts`](src/app/api/connections/route.ts) | Validates connection input, normalizes base URLs, creates safe metadata, and stores/clears server-side tokens. |
| [`src/lib/server/token-cookies.ts`](src/lib/server/token-cookies.ts) | Seals tokens into HTTP-only cookies and requires the saved base URL to match at read time. |
| [`src/app/api/agent-card/route.ts`](src/app/api/agent-card/route.ts) | Performs public Agent Card discovery with timeout and returns raw plus normalized forms. |
| [`src/lib/a2a/protocol.ts`](src/lib/a2a/protocol.ts) | Normalizes Agent Cards, selects JSON-RPC, builds `SendMessage`, and extracts assistant text/task/context identity. |
| [`src/app/api/chat/route.ts`](src/app/api/chat/route.ts) | Resolves credentials, re-discovers and validates the endpoint, sends the 60-second unary A2A request, and maps the response to `ChatMessage`. |
| [`src/lib/server/http.ts`](src/lib/server/http.ts) | Supplies URL/private-network/origin validation, safe connection construction, and local JSON error envelopes. |
| [`src/lib/local-store.ts`](src/lib/local-store.ts) | Sanitizes all browser state during load/save and preserves only recognized fields. |
| [`src/lib/types.ts`](src/lib/types.ts) | Separates connection input, safe metadata, browser session/message, and normalized Agent Card contracts. |
| [`../a2a-uipath-agent/server.py`](../a2a-uipath-agent/server.py) | Advertises both bindings, conditionally authenticates A2A routes when configured, registers the SDK handler/store, emits task events, and delegates to the UiPath-backed agent. |

## 9. Packet and endpoint cheat sheet

| Hop or operation | Method and endpoint | Packet/result |
|---|---|---|
| Save connection | `POST /api/connections` | Local `ConnectionInput` -> safe `{ connection }`; token moves to sealed cookie. |
| Discover card through app | `POST /api/agent-card` | Local `{ connection }` -> `{ agentCard, rawAgentCard }`. |
| Public remote discovery | `GET /.well-known/agent-card.json` | Raw A2A Agent Card; no bearer header in this implementation. |
| Browser chat | `POST /api/chat` | Local `ChatRequestInput` -> `{ message: ChatMessage }`. |
| Current remote send | `POST /a2a/jsonrpc` | JSON-RPC `SendMessage` -> JSON-RPC `result.task` or `result.message`. |
| HTTP+JSON unary alternative | `POST /a2a/rest/message:send` | Direct send body -> direct task/message response wrapper. |
| JSON-RPC cancellation | `POST /a2a/jsonrpc`, method `CancelTask` | JSON-RPC params identify the task; the response returns the resulting task or an RPC error. Not implemented by this client. |
| HTTP+JSON cancellation | `POST /a2a/rest/tasks/{id}:cancel` | The task ID is carried in the URL; success returns the canceled `Task` directly. Not implemented by this client. |
| JSON-RPC streaming alternative | `POST /a2a/jsonrpc`, `SendStreamingMessage` | SSE events. |
| HTTP+JSON streaming alternative | `POST /a2a/rest/message:stream` | SSE events. |
| JSON-RPC task lookup | `POST /a2a/jsonrpc`, `GetTask` | Task snapshot. |
| HTTP+JSON task lookup | `GET /a2a/rest/tasks/{id}` | Task snapshot. |
| JSON-RPC task subscription | `POST /a2a/jsonrpc`, `SubscribeToTask` | SSE events for an existing task. |
| HTTP+JSON task subscription | `GET` or `POST /a2a/rest/tasks/{id}:subscribe` | SSE events for an existing task. |

## 10. Capability boundary summary

| Implemented today | Protocol/server can support, but client does not | Future work, not specified or planned |
|---|---|---|
| Public Agent Card discovery; raw and normalized card storage; sealed A2A bearer cookie; same-origin JSON-RPC selection; unary `SendMessage`; one request kept open up to 60 seconds; final task/message text extraction; task/context ID persistence and context reuse. | HTTP+JSON `message:send`; `SendStreamingMessage` / `message:stream`; `SubscribeToTask` / `tasks/{id}:subscribe`; `GetTask` / `tasks/{id}` polling; cancellation; SSE event delivery. | A client-resident chat agent that chooses remote agents, delegates work, tracks multiple tasks/contexts, decides how to wait, and synthesizes results. Runtime, routing, security, persistence, and recovery designs remain undecided. |

The shortest correct mental model is: **discover publicly, seal a user-entered credential server-side without echoing or persisting it in client state, send one A2A JSON-RPC message, let the remote SDK aggregate internal task events, receive one final packet, then persist only safe browser state.**
