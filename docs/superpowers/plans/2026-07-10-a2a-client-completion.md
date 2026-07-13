# A2A Client Completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the existing A2A client v1 with A2A context correlation, accurate runtime defaults, actionable failures, explicit discovery status, clean builds, and a verified Vercel deployment.

**Architecture:** Extend the existing reducer, client API wrappers, and App Router route handlers without changing the browser-local non-secret state and server-only token boundary. Implement each behavior test-first, keep deployments until after the local verification gate, and require approval before Vercel linking, secret configuration, or production deployment.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS, Vitest, React Testing Library, A2A JSON-RPC 1.0, encrypted HTTP-only cookies, Vercel CLI.

## Global Constraints

- Work from `/home/jamesdickson/projects/a2a-project/a2a-client`; it is the actual Git repository.
- Read the relevant installed Next.js 16 guide under `node_modules/next/dist/docs/` before changing Next.js route, environment, or Turbopack behavior.
- Preserve the existing server-only bearer-token boundary. Never return or persist a bearer token in browser-readable state.
- Keep browser-local connections, sessions, and message history. Do not add a database.
- Keep the implementation demo-grade. Do not add streaming, push notifications, accounts, or unrelated production hardening.
- Use `SendMessage`, `ROLE_USER`, `A2A-Version: 1.0`, and the discovered same-origin JSON-RPC URL.
- Run `npm test` after every JavaScript or TypeScript change.
- Run `npm test`, `npm run lint`, and `npm run build` before any deployment.
- Do not commit `.env.local`, bearer tokens, cookie secrets, Vercel credentials, or `.vercel/`.
- Obtain explicit user approval before `vercel link`, adding Vercel environment variables, or deploying production.
- This plan supersedes the unchecked task state in the workspace-level `docs/superpowers/plans/2026-07-09-a2a-client-vercel.md`.

---

## File Structure

Files created or extended by this plan:

- `src/lib/types.ts`: optional A2A context input, structured discovery state, and failed-message error code.
- `src/lib/a2a/protocol.ts`: optional `contextId` on outbound A2A messages.
- `src/app/api/chat/route.ts`: forwards context and maps timeouts.
- `src/app/api/config/route.ts`: returns safe runtime default metadata only.
- `src/lib/server/http.ts`: reusable timeout detection.
- `src/lib/client/api.ts`: typed API errors and runtime config fetch.
- `src/lib/local-store.ts`: discovery-field migration and runtime-default merge.
- `src/lib/client/state.ts`: discovery success/failure transitions.
- `src/hooks/useA2AClient.ts`: bootstrap, operation errors, context selection, retry, and connection test orchestration.
- `src/components/ConnectionModal.tsx`: inline save errors and public discovery test.
- `src/components/ChatPane.tsx`: retry and edit-connection recovery actions.
- `src/components/Sidebar.tsx`: auth, discovery, and last-checked status.
- `src/components/AgentCardPanel.tsx`: selected-agent discovery status and last-checked time.
- `src/components/A2AClientPage.tsx`: wires page error recovery and modal actions.
- `next.config.ts`: pins the Turbopack application root.
- `README.md`: concise local and Vercel release instructions.

### Task 1: Preserve A2A Context Across A Local Session

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/a2a/protocol.ts`
- Modify: `src/lib/a2a/protocol.test.ts`
- Modify: `src/app/api/chat/route.ts`
- Modify: `src/app/api/chat/route.test.ts`
- Modify: `src/hooks/useA2AClient.ts`
- Modify: `src/hooks/useA2AClient.test.tsx`

**Interfaces:**
- Consumes: existing `ChatMessage.a2aContextId` returned by `/api/chat`.
- Produces: `ChatRequestInput.contextId?: string` and `buildSendMessageRequest(input)` support for `contextId?: string`.

- [x] **Step 1: Add failing protocol tests for context inclusion and omission**

Add these cases to `src/lib/a2a/protocol.test.ts`:

```ts
it("includes an existing A2A context on a follow-up message", () => {
  const request = buildSendMessageRequest({
    text: "follow up",
    requestId: "request-2",
    messageId: "message-2",
    contextId: "context-1",
  });

  expect(request.params.message).toEqual({
    messageId: "message-2",
    contextId: "context-1",
    role: "ROLE_USER",
    parts: [{ text: "follow up" }],
  });
});

it("omits contextId for the first message in a session", () => {
  const request = buildSendMessageRequest({
    text: "first message",
    requestId: "request-1",
    messageId: "message-1",
  });

  expect(request.params.message).not.toHaveProperty("contextId");
});
```

- [x] **Step 2: Add a failing chat-route test for context forwarding**

In `src/app/api/chat/route.test.ts`, extend the successful proxy request body with
`contextId: "ctx-existing"`, then inspect the second fetch call:

```ts
const rpcRequest = JSON.parse(
  String((fetchMock.mock.calls[1][1] as RequestInit).body),
);

expect(rpcRequest.params.message).toMatchObject({
  contextId: "ctx-existing",
  role: "ROLE_USER",
  parts: [{ text: "Hi" }],
});
```

- [x] **Step 3: Add failing hook tests for same-session and new-session behavior**

Add one hook test whose loaded state contains a selected session and an assistant
message with `a2aContextId: "ctx-1"`. After `sendMessage("Follow up")`, assert:

```ts
expect(mocks.sendChatMessage).toHaveBeenCalledWith(
  expect.objectContaining({
    sessionId: "session-1",
    message: "Follow up",
    contextId: "ctx-1",
  }),
);
```

Add a second test with no selected session and assert the first call omits context:

```ts
expect(mocks.sendChatMessage.mock.calls[0][0].contextId).toBeUndefined();
```

- [x] **Step 4: Run the focused tests and verify the new assertions fail**

Run:

```bash
npm test -- src/lib/a2a/protocol.test.ts src/app/api/chat/route.test.ts src/hooks/useA2AClient.test.tsx
```

Expected: FAIL because `contextId` is not accepted or forwarded.

- [x] **Step 5: Extend the shared and JSON-RPC request types**

Add to `ChatRequestInput` in `src/lib/types.ts`:

```ts
contextId?: string;
```

Change the message shape in `A2AJsonRpcRequest` in `src/lib/a2a/protocol.ts` to:

```ts
message: {
  messageId: string;
  contextId?: string;
  role: "ROLE_USER";
  parts: Array<{ text: string }>;
};
```

Extend the builder input and message construction:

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

- [x] **Step 6: Forward context through the chat route**

Change the JSON-RPC body in `src/app/api/chat/route.ts` to:

```ts
body: JSON.stringify(
  buildSendMessageRequest({
    text: body.message,
    contextId: body.contextId,
  }),
),
```

- [x] **Step 7: Select the latest session context in the hook**

Add this helper above `useA2AClient`:

```ts
function findLatestContextId(messages: ChatMessage[], sessionId: string): string | undefined {
  return messages
    .filter((message) => message.sessionId === sessionId && message.a2aContextId)
    .at(-1)?.a2aContextId;
}
```

Add the context to the existing `sendChatMessage` call:

```ts
const contextId = findLatestContextId(state.messages, session.id);

const assistant = await sendChatMessage({
  connection: selectedConnection,
  sessionId: session.id,
  message: text,
  contextId,
});
```

- [x] **Step 8: Run focused and full tests**

Run:

```bash
npm test -- src/lib/a2a/protocol.test.ts src/app/api/chat/route.test.ts src/hooks/useA2AClient.test.tsx
npm test
```

Expected: focused tests PASS and the full suite reports zero failures.

- [x] **Step 9: Commit the context work**

```bash
git add src/lib/types.ts src/lib/a2a/protocol.ts src/lib/a2a/protocol.test.ts src/app/api/chat/route.ts src/app/api/chat/route.test.ts src/hooks/useA2AClient.ts src/hooks/useA2AClient.test.tsx
git commit -m "feat: preserve a2a session context"
```

### Task 2: Add Persistent Discovery Status And Migration

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/defaults.ts`
- Modify: `src/lib/server/http.ts`
- Modify: `src/lib/local-store.ts`
- Modify: `src/lib/local-store.test.ts`
- Modify: `src/lib/client/state.ts`
- Modify: `src/lib/client/state.test.ts`

**Interfaces:**
- Consumes: existing `ConnectionMetadata.agentCard` and `updatedAt`.
- Produces: `DiscoveryStatus`, `ConnectionMetadata.discoveryStatus`, `ConnectionMetadata.lastCheckedAt`, and the `agent-card.failed` reducer action.

- [x] **Step 1: Write failing local-storage migration tests**

Add a test that stores an old connection with an agent card but no discovery
fields, then assert:

```ts
const loaded = loadClientState(localStorage);

expect(loaded.connections[0]).toMatchObject({
  discoveryStatus: "available",
});
```

Add a second old connection without an agent card and assert:

```ts
expect(loaded.connections[0]).toMatchObject({
  discoveryStatus: "not_checked",
});
```

- [x] **Step 2: Write failing reducer tests for success and failure timestamps**

Add these actions to `src/lib/client/state.test.ts`:

```ts
const discovered = clientReducer(state, {
  type: "agent-card.saved",
  connectionId: "agent-1",
  agentCard: { name: "Agent", skills: [] },
  checkedAt: "2026-07-10T12:00:00.000Z",
});

expect(discovered.connections[0]).toMatchObject({
  discoveryStatus: "available",
  lastCheckedAt: "2026-07-10T12:00:00.000Z",
});

const failed = clientReducer(state, {
  type: "agent-card.failed",
  connectionId: "agent-1",
  checkedAt: "2026-07-10T12:01:00.000Z",
});

expect(failed.connections[0]).toMatchObject({
  discoveryStatus: "failed",
  lastCheckedAt: "2026-07-10T12:01:00.000Z",
});
```

- [x] **Step 3: Run the focused tests and verify they fail**

```bash
npm test -- src/lib/local-store.test.ts src/lib/client/state.test.ts
```

Expected: FAIL because discovery metadata and the failure action do not exist.

- [x] **Step 4: Add the discovery types and safe defaults**

Add to `src/lib/types.ts`:

```ts
export type DiscoveryStatus = "not_checked" | "available" | "failed";
```

Extend `ConnectionMetadata`:

```ts
discoveryStatus?: DiscoveryStatus;
lastCheckedAt?: string;
```

Add `discoveryStatus: "not_checked"` in both `getDefaultConnection` in
`src/lib/defaults.ts` and the object returned by `safeConnection` in
`src/lib/server/http.ts`.

- [x] **Step 5: Migrate discovery fields during local-state sanitization**

In `sanitizeConnection`, sanitize the agent card once and derive status:

```ts
const agentCard = sanitizeAgentCard(record.agentCard);
const rawDiscoveryStatus = readString(record, "discoveryStatus");
const discoveryStatus =
  rawDiscoveryStatus === "not_checked" ||
  rawDiscoveryStatus === "available" ||
  rawDiscoveryStatus === "failed"
    ? rawDiscoveryStatus
    : agentCard
      ? "available"
      : "not_checked";
```

Return these fields:

```ts
agentCard,
discoveryStatus,
lastCheckedAt: readString(record, "lastCheckedAt"),
```

- [x] **Step 6: Make reducer transitions deterministic**

Change the action union in `src/lib/client/state.ts`:

```ts
| {
    type: "agent-card.saved";
    connectionId: string;
    agentCard: AgentCardSummary;
    checkedAt: string;
  }
| { type: "agent-card.failed"; connectionId: string; checkedAt: string }
```

Implement the two cases:

```ts
case "agent-card.saved":
  return {
    ...state,
    connections: state.connections.map((connection) =>
      connection.id === action.connectionId
        ? {
            ...connection,
            agentCard: action.agentCard,
            discoveryStatus: "available",
            lastCheckedAt: action.checkedAt,
            updatedAt: action.checkedAt,
          }
        : connection,
    ),
  };
case "agent-card.failed":
  return {
    ...state,
    connections: state.connections.map((connection) =>
      connection.id === action.connectionId
        ? {
            ...connection,
            discoveryStatus: "failed",
            lastCheckedAt: action.checkedAt,
            updatedAt: action.checkedAt,
          }
        : connection,
    ),
  };
```

Update existing `agent-card.saved` dispatches and tests to pass
`checkedAt: new Date().toISOString()` or a fixed test timestamp.

- [x] **Step 7: Run focused and full tests**

```bash
npm test -- src/lib/local-store.test.ts src/lib/client/state.test.ts
npm test
```

Expected: all tests PASS.

- [x] **Step 8: Commit the discovery model**

```bash
git add src/lib/types.ts src/lib/defaults.ts src/lib/server/http.ts src/lib/local-store.ts src/lib/local-store.test.ts src/lib/client/state.ts src/lib/client/state.test.ts src/hooks/useA2AClient.ts src/hooks/useA2AClient.test.tsx
git commit -m "feat: track agent discovery status"
```

### Task 3: Hydrate The Default Connection From Runtime Configuration

**Files:**
- Create: `src/app/api/config/route.ts`
- Create: `src/app/api/config/route.test.ts`
- Modify: `src/lib/client/api.ts`
- Modify: `src/lib/local-store.ts`
- Modify: `src/lib/local-store.test.ts`
- Modify: `src/hooks/useA2AClient.ts`
- Modify: `src/hooks/useA2AClient.test.tsx`

**Interfaces:**
- Consumes: `getServerConfig()`, `safeConnection()`, and `DEFAULT_CONNECTION_ID`.
- Produces: `GET /api/config`, `AppConfig`, and `fetchAppConfig(): Promise<AppConfig>`.

- [x] **Step 1: Read the installed Next.js runtime-environment guidance**

Read:

```bash
sed -n '1,240p' node_modules/next/dist/docs/01-app/02-guides/environment-variables.md
sed -n '1,180p' node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md
```

Expected: confirm non-`NEXT_PUBLIC_` variables remain server-only and Route
Handlers can project safe runtime values.

- [x] **Step 2: Write failing config-route tests**

Create `src/app/api/config/route.test.ts`. Mock `getServerConfig` to return:

```ts
{
  cookieSecret: "12345678901234567890123456789012",
  defaultAgent: {
    id: "default-uipath-web-search-agent",
    name: "Environment Agent",
    baseUrl: "https://environment.example.com",
    bearerToken: "never-return-this-token",
  },
}
```

Assert without consuming the response twice:

```ts
const responseText = await response.clone().text();
const body = await response.json();

expect(response.status).toBe(200);
expect(body).toMatchObject({
  defaultConnection: {
    id: "default-uipath-web-search-agent",
    name: "Environment Agent",
    baseUrl: "https://environment.example.com",
    authMode: "bearer",
    hasToken: true,
    discoveryStatus: "not_checked",
  },
});
expect(responseText).not.toContain("never-return-this-token");
```

- [x] **Step 3: Write failing local-store merge tests**

Add tests for `loadClientState(localStorage, runtimeDefault)`:

```ts
expect(loaded.connections[0]).toMatchObject({
  id: "default-uipath-web-search-agent",
  name: "Environment Agent",
  baseUrl: "https://environment.example.com",
  hasToken: true,
});
```

Also assert that a user-created connection remains present and that an existing
default's agent card is cleared when its base URL changes.

- [x] **Step 4: Write a failing hook hydration test**

Add `fetchAppConfig` to the hoisted API mocks. Resolve it with a runtime default,
render the hook, and assert:

```ts
await waitFor(() => {
  expect(mocks.fetchAppConfig).toHaveBeenCalledTimes(1);
  expect(mocks.loadClientState).toHaveBeenCalledWith(
    window.localStorage,
    expect.objectContaining({ name: "Environment Agent", hasToken: true }),
  );
  expect(result.current.isReady).toBe(true);
});
```

- [x] **Step 5: Run the focused tests and verify they fail**

```bash
npm test -- src/app/api/config/route.test.ts src/lib/local-store.test.ts src/hooks/useA2AClient.test.tsx
```

Expected: FAIL because the route, API wrapper, and merge input do not exist.

- [x] **Step 6: Add the safe config route**

Create `src/app/api/config/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getServerConfig } from "@/lib/server/env";
import { safeConnection } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const config = getServerConfig();
  const defaultConnection = safeConnection({
    id: config.defaultAgent.id,
    name: config.defaultAgent.name,
    baseUrl: config.defaultAgent.baseUrl,
    authMode: "bearer",
    hasToken: Boolean(config.defaultAgent.bearerToken),
  });

  return NextResponse.json({ defaultConnection });
}
```

- [x] **Step 7: Add the client config contract and fetch wrapper**

In `src/lib/client/api.ts` add:

```ts
export interface AppConfig {
  defaultConnection: ConnectionMetadata;
}

export async function fetchAppConfig(): Promise<AppConfig> {
  return readJson<AppConfig>(
    await fetch("/api/config", {
      method: "GET",
      cache: "no-store",
    }),
  );
}
```

- [x] **Step 8: Merge the runtime default while preserving user state**

Change the load signature:

```ts
export function loadClientState(
  storage: Storage,
  defaultConnection = getDefaultConnection(),
): ClientState
```

Pass `defaultConnection` into `sanitizeClientState`. After sanitizing the
connections, replace only a connection with the reserved default ID:

```ts
function mergeRuntimeDefault(
  connections: ConnectionMetadata[],
  defaultConnection: ConnectionMetadata,
): ConnectionMetadata[] {
  return connections.map((connection) => {
    if (connection.id !== defaultConnection.id) {
      return connection;
    }

    const sameBaseUrl = connection.baseUrl === defaultConnection.baseUrl;
    return {
      ...connection,
      ...defaultConnection,
      createdAt: connection.createdAt,
      hasToken: sameBaseUrl
        ? connection.hasToken || defaultConnection.hasToken
        : defaultConnection.hasToken,
      agentCard: sameBaseUrl ? connection.agentCard : undefined,
      discoveryStatus: sameBaseUrl
        ? connection.discoveryStatus
        : defaultConnection.discoveryStatus,
      lastCheckedAt: sameBaseUrl ? connection.lastCheckedAt : undefined,
    };
  });
}
```

Use the runtime default when storage is empty or invalid. Do not add it back when
the user has custom connections and intentionally removed the default.

- [x] **Step 9: Fetch config before marking the hook ready**

Replace the synchronous hydration effect with a cancellable async effect:

```ts
useEffect(() => {
  let cancelled = false;

  async function hydrate(): Promise<void> {
    try {
      const config = await fetchAppConfig();
      if (!cancelled) {
        dispatch({
          type: "state.loaded",
          state: loadClientState(window.localStorage, config.defaultConnection),
        });
      }
    } catch (cause) {
      if (!cancelled) {
        dispatch({ type: "state.loaded", state: loadClientState(window.localStorage) });
        setError(cause instanceof Error ? cause.message : "Could not load app configuration");
      }
    } finally {
      if (!cancelled) {
        markReady();
      }
    }
  }

  void hydrate();
  return () => {
    cancelled = true;
  };
}, []);
```

Update all hook test setup to resolve `fetchAppConfig` with a safe default.

- [x] **Step 10: Run focused and full tests**

```bash
npm test -- src/app/api/config/route.test.ts src/lib/local-store.test.ts src/hooks/useA2AClient.test.tsx
npm test
```

Expected: all tests PASS and no serialized response contains the token value.

- [x] **Step 11: Commit runtime bootstrap**

```bash
git add src/app/api/config/route.ts src/app/api/config/route.test.ts src/lib/client/api.ts src/lib/local-store.ts src/lib/local-store.test.ts src/hooks/useA2AClient.ts src/hooks/useA2AClient.test.tsx
git commit -m "feat: hydrate runtime agent defaults"
```

### Task 4: Preserve API Error Codes And Map Timeouts

**Files:**
- Create: `src/lib/client/api.test.ts`
- Modify: `src/lib/client/api.ts`
- Modify: `src/lib/server/http.ts`
- Modify: `src/lib/server/http.test.ts`
- Modify: `src/app/api/chat/route.ts`
- Modify: `src/app/api/chat/route.test.ts`
- Modify: `src/app/api/agent-card/route.ts`
- Modify: `src/app/api/agent-card/route.test.ts`

**Interfaces:**
- Consumes: existing `{ error: { code, message } }` route responses.
- Produces: `ApiClientError` and `isTimeoutError(error: unknown): boolean`.

- [x] **Step 1: Write a failing typed-client-error test**

Create `src/lib/client/api.test.ts` and stub fetch to return:

```ts
new Response(
  JSON.stringify({
    error: { code: "MISSING_TOKEN", message: "This agent requires a bearer token" },
  }),
  { status: 401, headers: { "Content-Type": "application/json" } },
)
```

Assert:

```ts
await expect(sendChatMessage(input)).rejects.toMatchObject({
  name: "ApiClientError",
  code: "MISSING_TOKEN",
  status: 401,
  message: "This agent requires a bearer token",
});
```

- [x] **Step 2: Write failing timeout tests**

In `src/lib/server/http.test.ts` assert:

```ts
expect(isTimeoutError(Object.assign(new Error("timed out"), { name: "TimeoutError" }))).toBe(true);
expect(isTimeoutError(new Error("network failed"))).toBe(false);
```

In both route test files, reject the relevant fetch with a `TimeoutError` and
assert HTTP 504 with:

```ts
{
  error: {
    code: "TIMEOUT",
    message: "Agent request timed out",
  },
}
```

Use `Agent discovery timed out` for `/api/agent-card` if the timeout happens
during card discovery.

- [x] **Step 3: Run the focused tests and verify they fail**

```bash
npm test -- src/lib/client/api.test.ts src/lib/server/http.test.ts src/app/api/chat/route.test.ts src/app/api/agent-card/route.test.ts
```

Expected: FAIL because errors are plain `Error` objects and timeouts map to
generic network/discovery errors.

- [x] **Step 4: Add the typed browser API error**

Add to `src/lib/client/api.ts`:

```ts
export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}
```

Replace `readJson` error handling with:

```ts
async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) {
    throw new ApiClientError(
      body?.error?.code || "HTTP_ERROR",
      body?.error?.message || `Request failed with HTTP ${response.status}`,
      response.status,
    );
  }
  return body as T;
}
```

Update `readErrorMessage` or remove it by using `readJson` consistently for
delete responses. A 204 delete remains a special success path.

- [x] **Step 5: Add reusable timeout detection**

Add to `src/lib/server/http.ts`:

```ts
export function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}
```

- [x] **Step 6: Map chat and discovery timeouts**

In `discoverJsonRpcUrl`, rethrow a typed timeout instead of falling back:

```ts
if (isTimeoutError(error)) {
  throw new A2AClientError("Agent request timed out", "TIMEOUT", 504);
}
```

In the final chat-route catch, before the generic network error:

```ts
if (isTimeoutError(error)) {
  return jsonError("TIMEOUT", "Agent request timed out", 504);
}
```

In `src/app/api/agent-card/route.ts`:

```ts
if (isTimeoutError(error)) {
  return jsonError("TIMEOUT", "Agent discovery timed out", 504);
}
```

- [x] **Step 7: Run focused and full tests**

```bash
npm test -- src/lib/client/api.test.ts src/lib/server/http.test.ts src/app/api/chat/route.test.ts src/app/api/agent-card/route.test.ts
npm test
```

Expected: all tests PASS.

- [x] **Step 8: Commit typed errors and timeout mapping**

```bash
git add src/lib/client/api.ts src/lib/client/api.test.ts src/lib/server/http.ts src/lib/server/http.test.ts src/app/api/chat/route.ts src/app/api/chat/route.test.ts src/app/api/agent-card/route.ts src/app/api/agent-card/route.test.ts
git commit -m "fix: expose actionable client errors"
```

### Task 5: Add Save, Refresh, Delete, Edit-Token, And Retry Recovery

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/local-store.ts`
- Modify: `src/hooks/useA2AClient.ts`
- Modify: `src/hooks/useA2AClient.test.tsx`
- Modify: `src/components/ConnectionModal.tsx`
- Modify: `src/components/ConnectionModal.test.tsx`
- Modify: `src/components/ChatPane.tsx`
- Create: `src/components/ChatPane.test.tsx`
- Modify: `src/components/A2AClientPage.tsx`
- Modify: `src/components/A2AClientPage.test.tsx`

**Interfaces:**
- Consumes: `ApiClientError`, discovery failure action, and existing failed assistant messages.
- Produces: `ChatMessage.errorCode`, `ClientPageError`, and `retryMessage(failedMessageId)`.

- [x] **Step 1: Write failing hook tests for operation errors**

Add tests that reject `saveConnection`, `fetchAgentCard`, and `deleteConnection`.
Assert that:

```ts
await expect(result.current.saveConnectionAndDiscover(input)).rejects.toThrow("Save failed");
expect(result.current.error).toMatchObject({ message: "Save failed" });
```

For refresh failure:

```ts
expect(result.current.error).toMatchObject({
  message: "Discovery failed",
  connectionId: "conn-1",
});
expect(result.current.state.connections[0].discoveryStatus).toBe("failed");
```

For delete failure, assert the connection remains in state and the error is
visible.

- [x] **Step 2: Write a failing retry test without duplicate user messages**

Load one session with a user message and failed assistant message. Resolve the
retry API call with a successful assistant response. Assert:

```ts
await act(async () => {
  await result.current.retryMessage("assistant-failed");
});

expect(mocks.sendChatMessage).toHaveBeenCalledTimes(1);
expect(result.current.visibleMessages.filter((message) => message.role === "user")).toHaveLength(1);
expect(result.current.visibleMessages.find((message) => message.id === "assistant-failed")).toMatchObject({
  status: "sent",
  content: "Retry succeeded",
});
```

- [x] **Step 3: Write failing modal and chat recovery component tests**

In `ConnectionModal.test.tsx`, reject `onSave`, click Save, and assert the modal
stays open with `Save failed` visible.

Create `ChatPane.test.tsx` with a failed assistant message. Assert Retry calls
`onRetry(message.id)`. Add a `MISSING_TOKEN` case and assert Edit connection
calls `onEditConnection`.

- [x] **Step 4: Run focused tests and verify they fail**

```bash
npm test -- src/hooks/useA2AClient.test.tsx src/components/ConnectionModal.test.tsx src/components/ChatPane.test.tsx src/components/A2AClientPage.test.tsx
```

Expected: FAIL because structured page errors and recovery actions are absent.

- [x] **Step 5: Persist an error code on failed messages**

Extend `ChatMessage` in `src/lib/types.ts`:

```ts
errorCode?: string;
```

Add to `sanitizeMessage` in `src/lib/local-store.ts`:

```ts
errorCode: readString(record, "errorCode"),
```

- [x] **Step 6: Add page-error and API-error helpers to the hook**

Add:

```ts
export interface ClientPageError {
  code?: string;
  message: string;
  connectionId?: string;
}

function toPageError(cause: unknown, connectionId?: string): ClientPageError {
  return {
    code: cause instanceof ApiClientError ? cause.code : undefined,
    message: cause instanceof Error ? cause.message : "Request failed",
    connectionId,
  };
}
```

Change `error` state to `ClientPageError | undefined`. Wrap save, refresh, and
delete in `try/catch`. Save must rethrow after setting the error so the modal can
stay open. Update pre-existing string calls such as the hydration fallback and
"Select an agent connection first" to `setError({ message: "..." })`. Use these
operation boundaries:

```ts
async function saveConnectionAndDiscover(input: ConnectionInput): Promise<void> {
  setError(undefined);

  let connection: ConnectionMetadata;
  try {
    connection = await saveConnection(input);
  } catch (cause) {
    setError(toPageError(cause, input.id));
    throw cause;
  }

  dispatch({ type: "connection.saved", connection });
  try {
    const checkedAt = new Date().toISOString();
    const agentCard = await fetchAgentCard(connection);
    dispatch({
      type: "agent-card.saved",
      connectionId: connection.id,
      agentCard,
      checkedAt,
    });
  } catch (cause) {
    dispatch({
      type: "agent-card.failed",
      connectionId: connection.id,
      checkedAt: new Date().toISOString(),
    });
    setError(toPageError(cause, connection.id));
  }
}

async function refreshAgentCard(connection: ConnectionMetadata): Promise<void> {
  setError(undefined);
  try {
    const checkedAt = new Date().toISOString();
    const agentCard = await fetchAgentCard(connection);
    dispatch({
      type: "agent-card.saved",
      connectionId: connection.id,
      agentCard,
      checkedAt,
    });
  } catch (cause) {
    dispatch({
      type: "agent-card.failed",
      connectionId: connection.id,
      checkedAt: new Date().toISOString(),
    });
    setError(toPageError(cause, connection.id));
  }
}

async function removeConnection(connectionId: string): Promise<void> {
  setError(undefined);
  try {
    await deleteConnection(connectionId);
    dispatch({ type: "connection.deleted", connectionId });
  } catch (cause) {
    setError(toPageError(cause, connectionId));
  }
}
```

Refresh failure must therefore dispatch:

```ts
dispatch({
  type: "agent-card.failed",
  connectionId: connection.id,
  checkedAt: new Date().toISOString(),
});
```

- [x] **Step 7: Preserve structured chat failure details**

In the send catch, derive the API code:

```ts
const message = cause instanceof Error ? cause.message : "A2A request failed";
const failed: ChatMessage = {
  ...pendingAssistant,
  status: "failed",
  content: message,
  error: message,
  errorCode: cause instanceof ApiClientError ? cause.code : undefined,
};
```

- [x] **Step 8: Implement retry against the existing message pair**

Add a helper that finds the nearest prior user message in the same session:

```ts
function findRetryUserMessage(
  messages: ChatMessage[],
  failedMessageId: string,
): ChatMessage | undefined {
  const failedIndex = messages.findIndex((message) => message.id === failedMessageId);
  if (failedIndex < 0) {
    return undefined;
  }

  const failed = messages[failedIndex];
  return messages
    .slice(0, failedIndex)
    .reverse()
    .find(
      (message) =>
        message.sessionId === failed.sessionId && message.role === "user",
    );
}
```

Implement retry without dispatching another user message:

```ts
async function retryMessage(failedMessageId: string): Promise<void> {
  setError(undefined);
  const failedIndex = state.messages.findIndex(
    (message) => message.id === failedMessageId && message.status === "failed",
  );
  const failed = state.messages[failedIndex];
  const userMessage = findRetryUserMessage(state.messages, failedMessageId);
  const session = state.sessions.find((item) => item.id === failed?.sessionId);
  const connection = state.connections.find(
    (item) => item.id === session?.connectionId,
  );

  if (!failed || !userMessage || !session || !connection) {
    setError({ message: "Could not retry this message" });
    return;
  }

  dispatch({
    type: "message.updated",
    message: {
      ...failed,
      content: "",
      status: "pending",
      error: undefined,
      errorCode: undefined,
    },
  });

  try {
    const assistant = await sendChatMessage({
      connection,
      sessionId: session.id,
      message: userMessage.content,
      contextId: findLatestContextId(
        state.messages.slice(0, failedIndex),
        session.id,
      ),
    });
    dispatch({
      type: "message.updated",
      message: { ...assistant, id: failed.id },
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "A2A request failed";
    dispatch({
      type: "message.updated",
      message: {
        ...failed,
        content: message,
        status: "failed",
        error: message,
        errorCode: cause instanceof ApiClientError ? cause.code : undefined,
      },
    });
  }
}
```

- [x] **Step 9: Keep save errors inside the connection modal**

Add `submitError` state. Clear it when the modal opens or submission begins.
Catch save failure before `finally`:

```ts
try {
  await onSave(input);
  onClose();
} catch (cause) {
  setSubmitError(cause instanceof Error ? cause.message : "Could not save connection");
} finally {
  setSaving(false);
}
```

Render the message with `role="alert"` above the buttons.

- [x] **Step 10: Add retry and edit actions to failed chat messages**

Extend `ChatPaneProps`:

```ts
onRetry: (messageId: string) => Promise<void>;
onEditConnection: () => void;
```

For failed assistant messages, render:

```tsx
<div className="mt-3 flex gap-2">
  <button type="button" onClick={() => void onRetry(message.id)}>
    Retry
  </button>
  {message.errorCode === "MISSING_TOKEN" || message.errorCode === "UNAUTHORIZED" ? (
    <button type="button" onClick={onEditConnection}>
      Edit connection
    </button>
  ) : null}
</div>
```

Use the existing restrained button styling and accessible text.

- [x] **Step 11: Wire page recovery**

In `A2AClientPage`, render `client.error.message`. When
`client.error.connectionId` resolves to a connection, show an Edit connection
button that opens the modal for it. Pass `client.retryMessage` and an edit
callback into `ChatPane`.

- [x] **Step 12: Run focused and full tests**

```bash
npm test -- src/hooks/useA2AClient.test.tsx src/components/ConnectionModal.test.tsx src/components/ChatPane.test.tsx src/components/A2AClientPage.test.tsx
npm test
```

Expected: all tests PASS; retry does not duplicate a user message.

- [x] **Step 13: Commit recovery behavior**

```bash
git add src/lib/types.ts src/lib/local-store.ts src/hooks/useA2AClient.ts src/hooks/useA2AClient.test.tsx src/components/ConnectionModal.tsx src/components/ConnectionModal.test.tsx src/components/ChatPane.tsx src/components/ChatPane.test.tsx src/components/A2AClientPage.tsx src/components/A2AClientPage.test.tsx
git commit -m "feat: add client recovery actions"
```

### Task 6: Add Test Connection And Visible Discovery Status

**Files:**
- Modify: `src/hooks/useA2AClient.ts`
- Modify: `src/hooks/useA2AClient.test.tsx`
- Modify: `src/components/ConnectionModal.tsx`
- Modify: `src/components/ConnectionModal.test.tsx`
- Modify: `src/components/Sidebar.tsx`
- Modify: `src/components/AgentCardPanel.tsx`
- Modify: `src/components/A2AClientPage.tsx`
- Modify: `src/components/A2AClientPage.test.tsx`

**Interfaces:**
- Consumes: public `/api/agent-card`, `DiscoveryStatus`, and `lastCheckedAt`.
- Produces: `testConnection(input): Promise<AgentCardSummary>`.

- [x] **Step 1: Write a failing hook test proving test does not persist**

Call `testConnection` with name and base URL. Resolve `fetchAgentCard` with a
card, then assert:

```ts
await expect(result.current.testConnection(input)).resolves.toMatchObject({
  name: "Discovered Agent",
});
expect(mocks.saveConnection).not.toHaveBeenCalled();
expect(result.current.state.connections).toEqual([]);
```

- [x] **Step 2: Write failing modal tests for test success and failure**

Add an `onTest` mock. Fill Name and Base URL, click Test connection, and assert
`Connected to Discovered Agent` appears. Reject the mock and assert the failure
appears inline without closing the modal.

- [x] **Step 3: Write failing status rendering assertions**

In page or focused component tests, render connections for each status and
assert:

```ts
expect(screen.getByText("Discovered")).toBeInTheDocument();
expect(screen.getByText("Discovery failed")).toBeInTheDocument();
expect(screen.getByText(/Last checked/)).toBeInTheDocument();
```

- [x] **Step 4: Run focused tests and verify they fail**

```bash
npm test -- src/hooks/useA2AClient.test.tsx src/components/ConnectionModal.test.tsx src/components/A2AClientPage.test.tsx
```

Expected: FAIL because test discovery and status copy are absent.

- [x] **Step 5: Add a temporary safe connection builder in the hook**

Implement:

```ts
async function testConnection(input: ConnectionInput): Promise<AgentCardSummary> {
  const now = new Date().toISOString();
  return fetchAgentCard({
    id: input.id || crypto.randomUUID(),
    name: input.name.trim(),
    baseUrl: input.baseUrl.trim(),
    authMode: input.authMode,
    hasToken: Boolean(input.bearerToken),
    createdAt: now,
    updatedAt: now,
    discoveryStatus: "not_checked",
  });
}
```

Return it from `useA2AClient`. The bearer token remains unused because v1
discovery is public.

- [x] **Step 6: Add Test connection to the modal**

Extend props:

```ts
onTest: (input: ConnectionInput) => Promise<AgentCardSummary>;
```

Extract form reading into one function used by Save and Test:

```ts
function readConnectionInput(form: HTMLFormElement): ConnectionInput {
  const formData = new FormData(form);
  const bearerToken = String(formData.get("bearerToken") ?? "").trim();
  return {
    id: connection?.id,
    name: String(formData.get("name") ?? ""),
    baseUrl: String(formData.get("baseUrl") ?? ""),
    authMode: bearerToken || connection?.hasToken ? "bearer" : "none",
    bearerToken: bearerToken || undefined,
  };
}

async function test(): Promise<void> {
  if (!formRef.current) {
    return;
  }

  setTesting(true);
  setTestResult(undefined);
  try {
    const card = await onTest(readConnectionInput(formRef.current));
    setTestResult({ tone: "success", message: `Connected to ${card.name}` });
  } catch (cause) {
    setTestResult({
      tone: "error",
      message: cause instanceof Error ? cause.message : "Connection test failed",
    });
  } finally {
    setTesting(false);
  }
}
```

Add independent `isTesting` and `testResult` state. Render:

```tsx
<button type="button" disabled={isSaving || isTesting} onClick={() => void test()}>
  {isTesting ? "Testing..." : "Test connection"}
</button>
<p className="text-xs text-slate-500">
  Tests public agent-card discovery. Bearer authentication is validated when you send a message.
</p>
```

Render success or failure with `role="status"` or `role="alert"`.

- [x] **Step 7: Render discovery and last-checked state**

Use this fallback wherever status is rendered:

```ts
const discoveryStatus =
  connection.discoveryStatus || (connection.agentCard ? "available" : "not_checked");
```

Map copy:

```ts
const discoveryLabel = {
  not_checked: "Not checked",
  available: "Discovered",
  failed: "Discovery failed",
}[discoveryStatus];
```

Render auth and discovery as separate badges. If `lastCheckedAt` exists, render:

```tsx
<span>Last checked {new Date(connection.lastCheckedAt).toLocaleString()}</span>
```

Use the same status in `Sidebar` and `AgentCardPanel`.

- [x] **Step 8: Wire the modal test callback**

Pass `client.testConnection` from `A2AClientPage` to `ConnectionModal`. Update
the component mocks and fixtures.

- [x] **Step 9: Run focused and full tests**

```bash
npm test -- src/hooks/useA2AClient.test.tsx src/components/ConnectionModal.test.tsx src/components/A2AClientPage.test.tsx
npm test
```

Expected: all tests PASS; test discovery does not call `saveConnection`.

- [x] **Step 10: Commit discovery UI**

```bash
git add src/hooks/useA2AClient.ts src/hooks/useA2AClient.test.tsx src/components/ConnectionModal.tsx src/components/ConnectionModal.test.tsx src/components/Sidebar.tsx src/components/AgentCardPanel.tsx src/components/A2AClientPage.tsx src/components/A2AClientPage.test.tsx
git commit -m "feat: show connection discovery status"
```

### Task 7: Remove Build Ambiguity And Finalize Release Documentation

**Files:**
- Modify: `next.config.ts`
- Modify: `README.md`
- Verify: `.env.local.example`

**Interfaces:**
- Consumes: installed Next.js 16 `turbopack.root` option.
- Produces: warning-free app-root detection and concise deployment instructions.

- [x] **Step 1: Read the installed Turbopack root documentation**

```bash
sed -n '1,220p' node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/turbopack.md
```

Expected: `turbopack.root` must be an absolute application directory.

- [x] **Step 2: Pin the application root**

Change `next.config.ts` to:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
```

- [x] **Step 3: Keep the README concise and operational**

Update the Vercel section to include:

```markdown
## Vercel

1. Link the project with `vercel link`.
2. Add `A2A_COOKIE_SECRET` for Production, Preview, and Development using the
   protected Vercel prompt or dashboard.
3. Optionally add `A2A_DEFAULT_AGENT_NAME`, `A2A_DEFAULT_AGENT_URL`, and
   `A2A_DEFAULT_AGENT_BEARER_TOKEN`.
4. Deploy with `vercel --prod`.

Never commit or print environment secret values. The runtime config endpoint
returns only safe connection metadata and token presence.
```

Keep the README focused on install, environment, verification, and deployment.

- [x] **Step 4: Verify the environment example contains names only**

Confirm `.env.local.example` contains no real token or generated secret:

```bash
rg -n 'A2A_' .env.local.example
git diff --check
```

Expected: only placeholders are present and `git diff --check` is clean.

- [x] **Step 5: Run the complete local verification gate**

```bash
npm test
npm run lint
npm run build
```

Expected:

- All test files pass with zero failures.
- ESLint exits 0.
- Next.js build exits 0.
- The multiple-lockfile workspace-root warning is absent.
- Build output lists `/`, `/api/config`, `/api/agent-card`, `/api/chat`,
  `/api/connections`, and `/api/connections/[connectionId]`.

If sandboxed Turbopack fails while binding an internal port, rerun the same
build outside the sandbox before diagnosing it as a code failure.

- [x] **Step 6: Commit build and documentation changes**

```bash
git add next.config.ts README.md .env.local.example
git commit -m "docs: finalize vercel release setup"
```

### Task 8: Link, Configure, Deploy, And Smoke-Test Vercel

**Files:**
- No tracked files expected.
- `.vercel/` may be created locally and must remain ignored.

**Interfaces:**
- Consumes: a clean verified commit, Vercel CLI authentication, and user-approved environment configuration.
- Produces: a production deployment URL and release verification evidence.

- [x] **Step 1: Re-run the release preflight from the app repository**

```bash
git status --short --branch
npm test
npm run lint
npm run build
```

Expected: clean worktree, zero test failures, lint exit 0, build exit 0.

- [ ] **Step 2: Check Vercel authentication without changing external state**

```bash
vercel --version
vercel whoami
```

Expected: Vercel CLI prints an authenticated account. If it reports no
credentials, stop and ask the user to complete `vercel login`; do not invent or
request a token in chat.

- [ ] **Step 3: Obtain approval for external changes**

Before continuing, report:

- The authenticated Vercel account.
- Whether `.vercel/` already links a project.
- The intended project name and scope/team.
- The environment variable names that must be added.
- That `vercel link`, environment changes, and `vercel --prod` will change
  external state.

Wait for explicit user approval.

- [ ] **Step 4: Link the project**

After approval:

```bash
vercel link
```

Expected: `.vercel/project.json` identifies the approved project and scope.
Do not commit `.vercel/`.

- [ ] **Step 5: Inspect environment variable names**

```bash
vercel env ls
```

Expected: confirm presence, not values, for:

- `A2A_COOKIE_SECRET` in Production, Preview, and Development.
- Optional `A2A_DEFAULT_AGENT_NAME`.
- Optional `A2A_DEFAULT_AGENT_URL`.
- Optional `A2A_DEFAULT_AGENT_BEARER_TOKEN`.

- [ ] **Step 6: Add missing environment variables through protected input**

Use the Vercel dashboard or interactive protected prompt. For example:

```bash
vercel env add A2A_COOKIE_SECRET production
vercel env add A2A_COOKIE_SECRET preview
vercel env add A2A_COOKIE_SECRET development
```

The cookie secret must contain at least 32 bytes of entropy. The user must enter
secret values through the prompt or dashboard. Do not place secret values in a
shell command, plan update, terminal transcript, commit, or response.

- [ ] **Step 7: Deploy production**

```bash
vercel --prod
```

Expected: deployment succeeds and returns a production URL. Record the URL, but
do not expose environment values.

- [ ] **Step 8: Verify public routes**

Replace `$DEPLOYMENT_URL` locally with the returned URL:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' "$DEPLOYMENT_URL/"
curl -sS -X POST "$DEPLOYMENT_URL/api/agent-card" \
  -H 'Content-Type: application/json' \
  --data '{"connection":{"id":"default-uipath-web-search-agent","name":"UiPath Web Search Agent","baseUrl":"https://tidy-log-6164.fly.dev","authMode":"bearer","hasToken":false,"createdAt":"2026-07-10T00:00:00.000Z","updatedAt":"2026-07-10T00:00:00.000Z","discoveryStatus":"not_checked"}}'
```

Expected: root returns HTTP 200 and the discovery proxy returns normalized agent
metadata without any bearer token.

- [ ] **Step 9: Complete the authenticated browser smoke test**

In the production UI:

1. Confirm the default connection name, URL, and token-presence badge match the
   Vercel environment.
2. Use Test connection and confirm agent-card discovery succeeds.
3. Save or update the bearer token through the UI if no default token is set.
4. Send a first message and confirm an assistant response.
5. Send a follow-up in the same local session and confirm another response.
6. Create a new session and confirm it starts without prior local messages.
7. Temporarily use an invalid token, confirm Edit connection appears, then
   restore the valid token.
8. Trigger a safe discovery failure with an invalid public URL and confirm the
   modal or page displays the error without losing the connection form.

Expected: all recovery and status states behave as designed, and no token is
visible in local storage or API response bodies.

- [ ] **Step 10: Report release evidence and final repository status**

Run:

```bash
git status --short --branch
```

Report:

- Production URL.
- Git commit deployed.
- Test, lint, and build results.
- Public discovery result.
- Authenticated first-message and follow-up result.
- Any remaining limitation.

Expected: `.vercel/` is ignored and the tracked worktree remains clean.

## Next-Session Kickoff

Start a new session in `/home/jamesdickson/projects/a2a-project/a2a-client` with:

```text
Use superpowers:executing-plans to execute
docs/superpowers/plans/2026-07-10-a2a-client-completion.md task-by-task.
Start at Task 1, use the required TDD red-green cycle, run npm test after every
JavaScript or TypeScript change, commit after each completed task, and stop at
the approval gate in Task 8 before changing Vercel state or setting secrets.
```

The executor must update the checkboxes in this plan as each step is completed
so the file remains the authoritative resume point.
