# Authenticated Agent Card Discovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an opt-in per-connection checkbox that sends the connection bearer token during Agent Card discovery.

**Architecture:** Persist a safe boolean on `ConnectionMetadata` and keep bearer-token values in the existing environment/encrypted-cookie boundary. Centralize server-side token resolution, then let each discovery path attach the header only when the boolean is true.

**Tech Stack:** Next.js App Router, React, TypeScript, Vitest, Testing Library.

## Global Constraints

- `sendBearerTokenOnDiscovery` defaults to `false` for new, default, and legacy connections.
- Bearer tokens never enter local storage or API responses.
- Discovery credentials go only to the normalized connection origin.
- Existing authenticated message behavior remains unchanged.
- Run `npm test` after JavaScript or TypeScript modifications.

---

### Task 1: Connection metadata, persistence, and modal control

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/defaults.ts`
- Modify: `src/lib/server/http.ts`
- Modify: `src/app/api/config/route.ts`
- Modify: `src/app/api/connections/route.ts`
- Modify: `src/app/api/agent/route.ts`
- Modify: `src/lib/local-store.ts`
- Modify: `src/components/ConnectionModal.tsx`
- Test: `src/components/ConnectionModal.test.tsx`
- Test: `src/app/api/connections/route.test.ts`
- Test: `src/lib/local-store.test.ts`

**Interfaces:**
- Produces: `ConnectionInput.sendBearerTokenOnDiscovery: boolean` and `ConnectionMetadata.sendBearerTokenOnDiscovery: boolean`.
- Produces: safe API and local-storage persistence of the boolean only.

- [ ] **Step 1: Write failing model, persistence, and modal tests**

Add assertions that the checkbox is unchecked for a new connection, restores a saved `true` value when editing, and submits the selected boolean. Add route and local-store assertions that a supplied `true` value survives while a missing legacy value becomes `false`.

```ts
expect(screen.getByRole("checkbox", {
  name: "Send bearer token during Agent Card discovery",
})).not.toBeChecked();

expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
  sendBearerTokenOnDiscovery: true,
}));

expect(body.connection.sendBearerTokenOnDiscovery).toBe(true);
expect(legacyConnection.sendBearerTokenOnDiscovery).toBe(false);
```

- [ ] **Step 2: Run tests and verify RED**

Run: `npm test -- --run src/components/ConnectionModal.test.tsx src/app/api/connections/route.test.ts src/lib/local-store.test.ts`

Expected: FAIL because the checkbox and metadata property do not exist.

- [ ] **Step 3: Implement the connection setting**

Add the required boolean to both connection interfaces. Thread it through `safeConnection`, connection save/config responses, front-end-agent request parsing, legacy sanitization, and the default connection. Read it from the modal with `formData.get("sendBearerTokenOnDiscovery") === "on"`; reset the checkbox from props in the existing effect.

```ts
export interface ConnectionMetadata {
  // existing fields
  sendBearerTokenOnDiscovery: boolean;
}

export interface ConnectionInput {
  // existing fields
  sendBearerTokenOnDiscovery: boolean;
}
```

Render an unchecked-by-default checkbox labeled exactly “Send bearer token during Agent Card discovery.” Update the test-connection helper text to describe public or authenticated discovery according to its checked state.

- [ ] **Step 4: Run tests and verify GREEN**

Run: `npm test -- --run src/components/ConnectionModal.test.tsx src/app/api/connections/route.test.ts src/lib/local-store.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/types.ts src/lib/defaults.ts src/lib/server/http.ts src/app/api/config/route.ts src/app/api/connections/route.ts src/app/api/agent/route.ts src/lib/local-store.ts src/components/ConnectionModal.tsx src/components/ConnectionModal.test.tsx src/app/api/connections/route.test.ts src/lib/local-store.test.ts
git commit -m "feat: configure authenticated agent discovery"
```

### Task 2: Server-side token resolution and connection-test discovery

**Files:**
- Create: `src/lib/server/connection-auth.ts`
- Create: `src/lib/server/connection-auth.test.ts`
- Modify: `src/lib/client/api.ts`
- Modify: `src/hooks/useA2AClient.ts`
- Modify: `src/app/api/agent-card/route.ts`
- Test: `src/app/api/agent-card/route.test.ts`
- Test: `src/hooks/useA2AClient.test.tsx`

**Interfaces:**
- Consumes: `ConnectionInput.sendBearerTokenOnDiscovery` from Task 1.
- Produces: `resolveConnectionBearerToken(connection, normalizedBaseUrl): Promise<string | undefined>`.
- Produces: Agent Card API support for a just-entered token or an existing encrypted/default token.

- [ ] **Step 1: Write failing token-resolution and Agent Card route tests**

Cover direct input token precedence, matching default environment token, encrypted-cookie fallback, missing token, opt-in Authorization header, and default-off header omission.

```ts
expect(fetch).toHaveBeenCalledWith(
  "https://agent.example.com/.well-known/agent-card.json",
  expect.objectContaining({
    headers: { Authorization: "Bearer secret-token" },
  }),
);
```

Add a `MISSING_TOKEN` test for an enabled connection without an input, environment, or cookie token.

- [ ] **Step 2: Run tests and verify RED**

Run: `npm test -- --run src/lib/server/connection-auth.test.ts src/app/api/agent-card/route.test.ts src/hooks/useA2AClient.test.tsx`

Expected: FAIL because token resolution and authenticated discovery are absent.

- [ ] **Step 3: Implement centralized token resolution and route behavior**

Resolve in this order: trimmed request token, matching default-agent environment token, then encrypted connection cookie. Change `fetchAgentCard` and the test-connection path to carry `ConnectionInput`, allowing a newly typed token to be used without storing it first.

When `sendBearerTokenOnDiscovery` is true, resolve the token before fetching. Return `MISSING_TOKEN` with status 401 if absent; otherwise add the Authorization header. When false, do not resolve or attach a token.

- [ ] **Step 4: Run tests and verify GREEN**

Run: `npm test -- --run src/lib/server/connection-auth.test.ts src/app/api/agent-card/route.test.ts src/hooks/useA2AClient.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/server/connection-auth.ts src/lib/server/connection-auth.test.ts src/lib/client/api.ts src/hooks/useA2AClient.ts src/app/api/agent-card/route.ts src/app/api/agent-card/route.test.ts src/hooks/useA2AClient.test.tsx
git commit -m "feat: authenticate agent card connection tests"
```

### Task 3: Direct-chat and front-end-agent discovery

**Files:**
- Modify: `src/app/api/chat/route.ts`
- Modify: `src/lib/server/a2a-remote.ts`
- Test: `src/app/api/chat/route.test.ts`
- Test: `src/lib/server/a2a-remote.test.ts`

**Interfaces:**
- Consumes: `resolveConnectionBearerToken` from Task 2.
- Produces: optional authenticated discovery for direct chat and orchestrated remote-agent calls.

- [ ] **Step 1: Write failing discovery-header tests**

For each path, assert that enabled discovery includes the bearer header and disabled discovery omits it while the later message request still includes its existing header.

```ts
expect(fetchMock).toHaveBeenNthCalledWith(
  1,
  "https://agent.example.com/.well-known/agent-card.json",
  expect.objectContaining({
    headers: { Authorization: "Bearer secret-token" },
  }),
);
```

Add missing-token coverage for enabled discovery.

- [ ] **Step 2: Run tests and verify RED**

Run: `npm test -- --run src/app/api/chat/route.test.ts src/lib/server/a2a-remote.test.ts`

Expected: FAIL because discovery requests currently omit Authorization.

- [ ] **Step 3: Implement opt-in headers in both paths**

Use the shared resolver. In direct chat, pass the resolved message token to discovery only when opted in. In `discoverRemoteAgent`, resolve before discovery when needed, attach the header conditionally, and keep the resolved token for the subsequent message request.

- [ ] **Step 4: Run tests and verify GREEN**

Run: `npm test -- --run src/app/api/chat/route.test.ts src/lib/server/a2a-remote.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/chat/route.ts src/app/api/chat/route.test.ts src/lib/server/a2a-remote.ts src/lib/server/a2a-remote.test.ts
git commit -m "feat: authenticate runtime agent discovery"
```

### Task 4: Full verification and documentation alignment

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-07-14-authenticated-agent-card-discovery.md`

**Interfaces:**
- Consumes: completed behavior from Tasks 1–3.
- Produces: concise setup guidance and checked plan state.

- [ ] **Step 1: Update README guidance**

State that bearer tokens always authenticate message calls for bearer connections, while Agent Card authentication is an explicit per-connection checkbox that defaults off.

- [ ] **Step 2: Run full verification**

Run:

```bash
npm test
npm run lint
npm run build
git diff --check
```

Expected: all commands exit 0.

- [ ] **Step 3: Mark completed plan checkboxes and commit**

```bash
git add README.md docs/superpowers/plans/2026-07-14-authenticated-agent-card-discovery.md
git commit -m "docs: explain authenticated agent discovery"
```
