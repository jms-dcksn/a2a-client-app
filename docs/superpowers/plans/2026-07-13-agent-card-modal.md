# Agent Card Modal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a sidebar-launched modal that shows a readable A2A agent-card summary, expandable raw discovery JSON, and fetch or refresh recovery actions.

**Architecture:** Preserve the raw JSON document beside the normalized summary in each connection's non-secret local state. A dedicated client modal renders the selected connection, while `A2AClientPage` owns the modal connection ID so successful discovery updates flow into the open modal through existing reducer state.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS, Lucide React, Vitest, Testing Library

## Global Constraints

- The sidebar action must not change the selected connection or session.
- The action remains available when discovery is unavailable or failed.
- Raw JSON must be the actual document returned by `/.well-known/agent-card.json`, not reconstructed normalized data.
- Existing stored connections without raw JSON remain valid.
- Bearer tokens and other secrets must not be added to browser-readable state.
- Follow the existing modal styling and client-component conventions.

---

### Task 1: Preserve the raw agent-card discovery document

**Files:**
- Modify: `src/lib/types.ts:9-36`
- Modify: `src/app/api/agent-card/route.ts:20-37`
- Test: `src/app/api/agent-card/route.test.ts`
- Modify: `src/lib/client/api.ts:1-74`
- Test: `src/lib/client/api.test.ts`
- Modify: `src/lib/client/state.ts:1-92`
- Test: `src/lib/client/state.test.ts`
- Modify: `src/lib/local-store.ts:1-188`
- Test: `src/lib/local-store.test.ts`
- Modify: `src/hooks/useA2AClient.ts:138-199,323-353`
- Test: `src/hooks/useA2AClient.test.tsx`

**Interfaces:**
- Produces: `RawAgentCard = Record<string, unknown>`.
- Produces: `AgentCardDiscoveryResult = { agentCard: AgentCardSummary; rawAgentCard: RawAgentCard }`.
- Changes: `fetchAgentCard(connection: ConnectionMetadata): Promise<AgentCardDiscoveryResult>`.
- Changes: `refreshAgentCard(connection: ConnectionMetadata): Promise<AgentCardDiscoveryResult>` and rejects after recording discovery failure.
- Extends: `ConnectionMetadata.rawAgentCard?: RawAgentCard` and the `agent-card.saved` reducer action.

- [x] **Step 1: Add failing API and client contract tests**

Extend the route test's successful expectation so the response includes the original document:

```typescript
await expect(response.json()).resolves.toEqual({
  agentCard: {
    name: "Weather Agent",
    providerName: "Acme",
    description: undefined,
    version: undefined,
    jsonRpcUrl: "https://agent.example.com/rpc",
    httpJsonUrl: undefined,
    skills: [{ id: "forecast", name: "Forecast", description: undefined }],
  },
  rawAgentCard: {
    name: "Weather Agent",
    provider: { organization: "Acme" },
    supportedInterfaces: [
      { protocolBinding: "JSONRPC", url: "https://agent.example.com/rpc" },
    ],
    skills: [{ id: "forecast", name: "Forecast" }],
  },
});
```

Add a client API test that mocks `/api/agent-card`, calls `fetchAgentCard(connection)`, and expects both `agentCard` and `rawAgentCard` to be returned unchanged.

- [x] **Step 2: Run the API contract tests and verify RED**

Run: `npm test -- src/app/api/agent-card/route.test.ts src/lib/client/api.test.ts`

Expected: FAIL because the route omits `rawAgentCard` and `fetchAgentCard` returns only the summary.

- [x] **Step 3: Implement the discovery result contract**

Add these types in `src/lib/types.ts`:

```typescript
export type RawAgentCard = Record<string, unknown>;

export interface AgentCardDiscoveryResult {
  agentCard: AgentCardSummary;
  rawAgentCard: RawAgentCard;
}
```

Add `rawAgentCard?: RawAgentCard` to `ConnectionMetadata`.

Update the route success path:

```typescript
const rawAgentCard = await response.json();
const agentCard = normalizeAgentCard(rawAgentCard);
return NextResponse.json({ agentCard, rawAgentCard });
```

Update `fetchAgentCard`:

```typescript
export async function fetchAgentCard(
  connection: ConnectionMetadata,
): Promise<AgentCardDiscoveryResult> {
  return readJson<AgentCardDiscoveryResult>(
    await fetch("/api/agent-card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connection }),
    }),
  );
}
```

- [x] **Step 4: Run the API contract tests and verify GREEN**

Run: `npm test -- src/app/api/agent-card/route.test.ts src/lib/client/api.test.ts`

Expected: both test files pass.

- [x] **Step 5: Add failing reducer and local-storage tests**

Update the `agent-card.saved` reducer test to dispatch:

```typescript
rawAgentCard: { name: "Agent", capabilities: { streaming: false } },
```

Then expect the saved connection to include that exact `rawAgentCard`.

Add local-storage tests that:

```typescript
const rawAgentCard = {
  name: "Agent One",
  provider: { organization: "Acme" },
  skills: [{ id: "search", name: "Search" }],
};
```

- Round-trip `rawAgentCard` with a connection.
- Drop array, string, and `null` raw-card values during load.
- Load an older connection with `agentCard` but no `rawAgentCard` as `available` with `rawAgentCard` undefined.
- Clear both card fields when the runtime default's base URL changes.

- [x] **Step 6: Run state persistence tests and verify RED**

Run: `npm test -- src/lib/client/state.test.ts src/lib/local-store.test.ts`

Expected: FAIL because the action and sanitizer do not preserve `rawAgentCard`.

- [x] **Step 7: Implement reducer and local-storage persistence**

Extend the reducer action:

```typescript
| {
    type: "agent-card.saved";
    connectionId: string;
    agentCard: AgentCardSummary;
    rawAgentCard: RawAgentCard;
    checkedAt: string;
  }
```

Save `rawAgentCard: action.rawAgentCard` beside `agentCard` in the reducer.

Add this local sanitizer:

```typescript
function sanitizeRawAgentCard(value: unknown): RawAgentCard | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as RawAgentCard;
}
```

Return `rawAgentCard: sanitizeRawAgentCard(record.rawAgentCard)` from `sanitizeConnection`. In `mergeRuntimeDefault`, preserve `rawAgentCard` only when `sameBaseUrl` is true and clear it otherwise.

- [x] **Step 8: Run state persistence tests and verify GREEN**

Run: `npm test -- src/lib/client/state.test.ts src/lib/local-store.test.ts`

Expected: both test files pass.

- [x] **Step 9: Add failing coordinator discovery tests**

Update discovery mocks to resolve an `AgentCardDiscoveryResult`:

```typescript
const discovery = {
  agentCard: { name: "Discovered Agent", skills: [] },
  rawAgentCard: { name: "Discovered Agent", skills: [] },
};
```

Add tests proving that `refreshAgentCard(connection)`:

- Resolves with `discovery` and stores both card representations.
- Rejects with `Discovery failed` after setting the connection's discovery state to `failed`.

Update the existing `testConnection` assertion to expect only `discovery.agentCard`.

- [x] **Step 10: Run coordinator tests and verify RED**

Run: `npm test -- src/hooks/useA2AClient.test.tsx`

Expected: FAIL because the coordinator treats the discovery result as an `AgentCardSummary` and swallows refresh failures.

- [x] **Step 11: Implement coordinator result handling**

In each successful discovery path, destructure and dispatch both representations:

```typescript
const { agentCard, rawAgentCard } = await fetchAgentCard(connection);
dispatch({
  type: "agent-card.saved",
  connectionId: connection.id,
  agentCard,
  rawAgentCard,
  checkedAt,
});
```

Keep `saveConnectionAndDiscover`'s existing behavior of saving the connection even if discovery fails. Change `refreshAgentCard` to return the successful discovery result and, in its catch block, dispatch failure state, set the page error, and `throw cause`. Change `testConnection` to return `(await fetchAgentCard(temporaryConnection)).agentCard`.

- [x] **Step 12: Run coordinator tests and verify GREEN**

Run: `npm test -- src/hooks/useA2AClient.test.tsx`

Expected: the coordinator test file passes.

- [x] **Step 13: Commit the discovery data layer**

```bash
git add src/lib/types.ts src/app/api/agent-card/route.ts src/app/api/agent-card/route.test.ts src/lib/client/api.ts src/lib/client/api.test.ts src/lib/client/state.ts src/lib/client/state.test.ts src/lib/local-store.ts src/lib/local-store.test.ts src/hooks/useA2AClient.ts src/hooks/useA2AClient.test.tsx
git commit -m "feat: preserve raw A2A agent cards"
```

---

### Task 2: Build the agent-card modal

**Files:**
- Create: `src/components/AgentCardModal.tsx`
- Create: `src/components/AgentCardModal.test.tsx`

**Interfaces:**
- Consumes: `connection?: ConnectionMetadata`, `open: boolean`, `onClose(): void`, and `onRefresh(connection: ConnectionMetadata): Promise<AgentCardDiscoveryResult>`.
- Produces: an accessible dialog with summary, raw disclosure, empty, loading, and inline error states.

- [x] **Step 1: Write failing modal rendering tests**

Create tests that render a discovered connection containing provider, version, both interface URLs, two skills, and raw JSON. Assert:

```typescript
expect(screen.getByRole("dialog", { name: /agent card/i })).toBeInTheDocument();
expect(screen.getByText("Weather Agent")).toBeInTheDocument();
expect(screen.getByText("Acme")).toBeInTheDocument();
expect(screen.getByText("forecast")).toBeInTheDocument();
expect(screen.getByText("https://agent.example.com/rpc")).toBeInTheDocument();
expect(screen.getByText(/"supportedInterfaces"/)).toBeInTheDocument();
```

Also assert the close control receives focus when the modal opens and invokes `onClose` when clicked.

- [x] **Step 2: Write failing empty, refresh, and failure tests**

For a connection without a card, assert `Fetch agent card` is present. Click it and assert `onRefresh(connection)` is called and the button reads `Fetching...` while pending.

Reject refresh with `new Error("Discovery failed")` and assert an inline alert contains `Discovery failed`, the dialog remains open, and the action becomes enabled for retry.

For a normalized card without `rawAgentCard`, assert the Raw JSON section explains `Refresh to capture the raw agent card.`

- [x] **Step 3: Run modal tests and verify RED**

Run: `npm test -- src/components/AgentCardModal.test.tsx`

Expected: FAIL because `AgentCardModal` does not exist.

- [x] **Step 4: Implement the modal**

Create a client component with this prop contract:

```typescript
interface AgentCardModalProps {
  connection?: ConnectionMetadata;
  open: boolean;
  onClose: () => void;
  onRefresh: (
    connection: ConnectionMetadata,
  ) => Promise<AgentCardDiscoveryResult>;
}
```

Use `useEffect`, `useRef`, and `useState` to focus the close button on open, reset stale errors when the connection changes, show `Fetching...` or `Refreshing...`, and catch refresh errors inline. Return `null` when closed or when no connection is supplied.

Render:

```tsx
<div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/30 px-4">
  <section
    aria-labelledby="agent-card-modal-title"
    aria-modal="true"
    className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl"
    role="dialog"
  >
```

The header contains `Agent card: ${connection.agentCard?.name || connection.name}` and the labelled close button. The body renders discovery status, base URL, timestamp, optional description/provider/version/interfaces, skill cards, and a native `<details>` disclosure with `JSON.stringify(connection.rawAgentCard, null, 2)` inside a wrapping `<pre>`. When no summary exists, render `No agent card has been discovered for this connection.` and `Fetch agent card`.

- [x] **Step 5: Run modal tests and verify GREEN**

Run: `npm test -- src/components/AgentCardModal.test.tsx`

Expected: all modal tests pass.

- [x] **Step 6: Commit the modal**

```bash
git add src/components/AgentCardModal.tsx src/components/AgentCardModal.test.tsx
git commit -m "feat: add agent card detail modal"
```

---

### Task 3: Wire the modal into the sidebar and page

**Files:**
- Modify: `src/components/Sidebar.tsx:3-98`
- Modify: `src/components/A2AClientPage.tsx:3-98`
- Test: `src/components/A2AClientPage.test.tsx`

**Interfaces:**
- Adds: `SidebarProps.onViewAgentCard(connection: ConnectionMetadata): void`.
- Consumes: `AgentCardModal` and `client.refreshAgentCard(connection)`.
- Preserves: existing selection, editing, deletion, and session callbacks.

- [x] **Step 1: Add failing page integration tests**

Add a test that clicks `View agent card for Second Agent` and asserts:

```typescript
expect(screen.getByRole("dialog", { name: /agent card/i })).toBeInTheDocument();
expect(screen.getByRole("heading", { name: "Agent card: Second Agent" })).toBeInTheDocument();
expect(mocks.dispatch).not.toHaveBeenCalledWith(
  expect.objectContaining({ type: "connection.selected" }),
);
```

Assert Close removes the dialog. Add a refresh test that clicks `Fetch agent card` and expects `mocks.refreshAgentCard` to receive the second connection. Add a test that the existing header Refresh control consumes a rejected refresh promise without producing an unhandled rejection.

- [x] **Step 2: Run page tests and verify RED**

Run: `npm test -- src/components/A2AClientPage.test.tsx`

Expected: FAIL because the sidebar view action and modal wiring do not exist.

- [x] **Step 3: Implement sidebar and page wiring**

Add `FileJson2` to the sidebar icon imports and add this prop:

```typescript
onViewAgentCard: (connection: ConnectionMetadata) => void;
```

Render the action before Settings:

```tsx
<button
  className="rounded-md p-1.5 hover:bg-slate-100"
  onClick={() => props.onViewAgentCard(connection)}
  type="button"
>
  <FileJson2 className="h-4 w-4" aria-hidden="true" />
  <span className="sr-only">View agent card for {connection.name}</span>
</button>
```

In `A2AClientPage`, store `viewingAgentCardConnectionId?: string`, derive the current connection from `client.state.connections`, pass `onViewAgentCard` to the sidebar, and render:

```tsx
<AgentCardModal
  connection={viewingAgentCardConnection}
  onClose={() => setViewingAgentCardConnectionId(undefined)}
  onRefresh={client.refreshAgentCard}
  open={Boolean(viewingAgentCardConnection)}
/>
```

Change the header refresh handler to explicitly consume the expected rejection:

```typescript
void client.refreshAgentCard(client.selectedConnection).catch(() => undefined);
```

- [x] **Step 4: Run page tests and verify GREEN**

Run: `npm test -- src/components/A2AClientPage.test.tsx`

Expected: all page tests pass.

- [x] **Step 5: Commit sidebar and page integration**

```bash
git add src/components/Sidebar.tsx src/components/A2AClientPage.tsx src/components/A2AClientPage.test.tsx
git commit -m "feat: open agent cards from the sidebar"
```

---

### Task 4: Verify the complete feature

**Files:**
- Modify: `docs/superpowers/plans/2026-07-13-agent-card-modal.md`

**Interfaces:**
- Consumes: all feature behavior from Tasks 1-3.
- Produces: a verified feature branch ready for integration.

- [x] **Step 1: Run the complete test suite**

Run: `npm test`

Expected: all tests pass with zero failures.

- [x] **Step 2: Run lint**

Run: `npm run lint`

Expected: ESLint exits successfully with no errors.

- [x] **Step 3: Run the production build**

Run: `npm run build`

Expected: Next.js compiles, completes TypeScript checking, and generates all routes successfully.

- [x] **Step 4: Review the feature diff**

Run: `git diff main...HEAD --check`

Expected: no whitespace errors.

Confirm the diff contains only the raw discovery contract, local persistence, modal, sidebar/page wiring, tests, and plan tracking.

- [x] **Step 5: Mark the plan complete and commit tracking**

Change every completed checkbox in this plan from `[ ]` to `[x]`, then run:

```bash
git add docs/superpowers/plans/2026-07-13-agent-card-modal.md
git commit -m "docs: complete agent card modal plan"
```
