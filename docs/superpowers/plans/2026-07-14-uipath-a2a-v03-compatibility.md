# UiPath A2A v0.3 Compatibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Make direct chat and optional front-end agent mode communicate with UiPath-hosted A2A v0.3 JSON-RPC agents while preserving existing A2A v1.0 behavior.

**Architecture:** Normalize v1.0 and legacy v0.3 Agent Cards into one versioned JSON-RPC endpoint, then use shared version-aware request builders from both server call paths. Keep authentication and same-origin enforcement unchanged, and extend the existing event parser to recognize v0.3 direct streaming results.

**Tech Stack:** Next.js App Router, TypeScript, Vitest, Web Fetch API, JSON-RPC 2.0, Server-Sent Events.

## Global Constraints

- Preserve the encrypted HTTP-only cookie boundary for bearer tokens.
- Preserve same-origin validation for every discovered JSON-RPC endpoint.
- Keep explicitly HTTP+JSON-only cards unsupported in this change.
- Treat a v0.3 top-level URL with missing or null `preferredTransport` as JSON-RPC only when no alternative interface is declared.
- Match the verified UiPath unary contract: `message/send`, message and text-part `kind` discriminators, `acceptedOutputModes: ["text/plain"]`, and `blocking: true`.
- Omit `A2A-Version` for v0.3 requests; retain `A2A-Version: 1.0` for v1.0.
- Run `npm test` after every TypeScript implementation change.
- Do not add dependencies.

---

### Task 1: Normalize versioned JSON-RPC endpoints and build v0.3 requests

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/a2a/protocol.ts`
- Test: `src/lib/a2a/protocol.test.ts`
- Modify: `src/lib/local-store.ts`
- Test: `src/lib/local-store.test.ts`

**Interfaces:**
- Produces: `A2AProtocolVersion = "0.3" | "1.0"`.
- Produces: `A2AJsonRpcEndpoint { url: string; protocolVersion: A2AProtocolVersion }`.
- Produces: `selectJsonRpcEndpoint(card): A2AJsonRpcEndpoint`.
- Extends: `AgentCardSummary.jsonRpcProtocolVersion?: A2AProtocolVersion`.
- Extends: `buildSendMessageRequest` and `buildSendStreamingMessageRequest` inputs with `protocolVersion?: A2AProtocolVersion`, defaulting to `1.0`.

- [x] **Step 1: Add failing Agent Card normalization and selection tests**

Add an exact UiPath-style v0.3 card fixture to `protocol.test.ts` and assert:

```ts
const card = normalizeAgentCard({
  name: "KYC_DocumentationValidationConversational",
  url: "https://staging.uipath.com/org/tenant/agenthub_/a2a/agent/version",
  protocolVersion: "0.3.0",
  preferredTransport: null,
  additionalInterfaces: [],
  capabilities: { streaming: true },
  skills: [{ id: "chat", name: "KYC_DocumentationValidationConversational" }],
});

expect(selectJsonRpcEndpoint(card)).toEqual({
  url: "https://staging.uipath.com/org/tenant/agenthub_/a2a/agent/version",
  protocolVersion: "0.3",
});
```

Also assert a legacy card with `preferredTransport: "HTTP+JSON"` remains unsupported and that a v1.0 interface with `protocolVersion: "1.0"` selects unchanged.

- [x] **Step 2: Run the protocol tests and verify RED**

Run: `npm test -- --run src/lib/a2a/protocol.test.ts`

Expected: FAIL because `selectJsonRpcEndpoint` and normalized protocol metadata do not exist.

- [x] **Step 3: Add failing v0.3 request-builder tests**

Assert unary v0.3 construction equals:

```ts
{
  jsonrpc: "2.0",
  id: "request-1",
  method: "message/send",
  params: {
    message: {
      kind: "message",
      messageId: "message-1",
      role: "user",
      parts: [{ kind: "text", text: "hello" }],
    },
    configuration: {
      acceptedOutputModes: ["text/plain"],
      blocking: true,
    },
  },
}
```

Assert streaming uses `message/stream`, includes the same accepted output modes, and omits `blocking`. Retain the existing v1.0 request assertions.

- [x] **Step 4: Implement minimal protocol metadata, selection, and builders**

In `types.ts`, add the version type and normalized card field. In
`protocol.ts`, normalize `0.3.0` to `0.3`, read both card generations, apply the
verified null-transport fallback narrowly, and build version-specific payloads.
Keep `selectJsonRpcUrl` as a compatibility wrapper if existing callers or tests
still consume it.

- [x] **Step 5: Run the focused tests and full suite**

Run:

```bash
npm test -- --run src/lib/a2a/protocol.test.ts
npm test
```

Expected: both PASS.

- [x] **Step 6: Add failing local-storage preservation test**

Store an `AgentCardSummary` with `jsonRpcProtocolVersion: "0.3"`, reload it,
and assert the value is retained. Also assert an unknown value is discarded.

- [x] **Step 7: Implement sanitizer support and verify**

Update `sanitizeAgentCard` to accept only `"0.3"` or `"1.0"`, then run:

```bash
npm test -- --run src/lib/local-store.test.ts
npm test
```

Expected: both PASS.

- [x] **Step 8: Commit Task 1**

```bash
git add src/lib/types.ts src/lib/a2a/protocol.ts src/lib/a2a/protocol.test.ts src/lib/local-store.ts src/lib/local-store.test.ts
git commit -m "feat: add A2A v0.3 protocol adapter"
```

### Task 2: Use the versioned adapter in direct chat

**Files:**
- Read before editing: `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`
- Modify: `src/app/api/chat/route.ts`
- Test: `src/app/api/chat/route.test.ts`

**Interfaces:**
- Consumes: `selectJsonRpcEndpoint` and version-aware `buildSendMessageRequest` from Task 1.
- Produces: direct chat sends the correct URL, body, and headers for either protocol version.

- [x] **Step 1: Read the installed Next.js Route Handler guidance**

Read the route-handler documentation before modifying the App Router endpoint,
as required by `AGENTS.md`.

- [x] **Step 2: Add a failing direct-chat UiPath v0.3 test**

Mock discovery with the exact legacy card shape and mock the successful probe
response:

```ts
{
  jsonrpc: "2.0",
  id: "probe-3",
  result: {
    kind: "message",
    role: "agent",
    parts: [{ kind: "text", text: "A2A probe successful" }],
    messageId: "",
    taskId: "task-uipath",
    contextId: "context-uipath",
  },
}
```

Assert the second fetch targets the card's top-level `url`, uses
`message/send`, includes `acceptedOutputModes` and `blocking`, and does not
include `A2A-Version`. Assert the API response preserves text, task ID, and
context ID.

- [x] **Step 3: Run the route test and verify RED**

Run: `npm test -- --run src/app/api/chat/route.test.ts`

Expected: FAIL with `UNSUPPORTED_PROTOCOL` or a v1.0-shaped outbound request.

- [x] **Step 4: Implement version-aware direct chat**

Change discovery to return `A2AJsonRpcEndpoint` rather than a URL string.
Resolve its URL through `resolveAllowedJsonRpcUrl`, pass its version to the
request builder, and add `A2A-Version: 1.0` only for v1.0 endpoints. Preserve
the conventional v1.0 fallback URL for transport-level discovery failures.

- [x] **Step 5: Run focused and full tests**

Run:

```bash
npm test -- --run src/app/api/chat/route.test.ts
npm test
```

Expected: both PASS, including existing auth and same-origin cases.

- [x] **Step 6: Commit Task 2**

```bash
git add src/app/api/chat/route.ts src/app/api/chat/route.test.ts
git commit -m "feat: send UiPath A2A v0.3 chat requests"
```

### Task 3: Use the versioned adapter in agent-mode delegation

**Files:**
- Modify: `src/lib/agent/types.ts`
- Modify: `src/lib/server/a2a-remote.ts`
- Test: `src/lib/server/a2a-remote.test.ts`

**Interfaces:**
- Consumes: `A2AJsonRpcEndpoint`, `selectJsonRpcEndpoint`, and version-aware request builders.
- Changes: `DiscoveredRemoteAgent` carries `jsonRpcEndpoint` rather than an unversioned URL.
- Produces: unary and streaming agent delegation for v0.3 and v1.0.

- [x] **Step 1: Add a failing v0.3 discovery and unary delegation test**

Assert discovery returns the same-origin top-level UiPath endpoint with version
`0.3`. Send a unary delegation and assert `message/send`, the v0.3 body, no
`A2A-Version` header, bearer auth preservation, and extraction of the verified
direct message result.

- [x] **Step 2: Run the focused test and verify RED**

Run: `npm test -- --run src/lib/server/a2a-remote.test.ts`

Expected: FAIL because discovery still requires `supportedInterfaces` and
delegation always sends the v1.0 request.

- [x] **Step 3: Implement versioned agent discovery and unary sending**

Carry the selected endpoint through `DiscoveredRemoteAgent`, use its URL and
version when sending, and conditionally include the version header. Update all
existing test fixtures to use the versioned endpoint while retaining v1.0
assertions.

- [x] **Step 4: Run focused and full tests**

Run:

```bash
npm test -- --run src/lib/server/a2a-remote.test.ts
npm test
```

Expected: both PASS.

- [x] **Step 5: Add failing v0.3 streaming tests**

Use SSE fixtures whose JSON-RPC `result` directly contains v0.3 objects with
`kind: "task"`, `kind: "status-update"`, `kind: "artifact-update"`, and
`kind: "message"`. Assert the outbound method is `message/stream`, the body
contains v0.3 discriminators and accepted output modes, and emitted progress,
text, task ID, and context ID match the stream.

- [x] **Step 6: Implement direct v0.3 streaming-result parsing**

Extend `parseStreamingEvent` to recognize direct result objects by `kind` while
preserving current wrapped v1.0 forms. Map v0.3 task status strings through the
existing state mapper and continue rejecting unknown events.

- [x] **Step 7: Run focused and full tests**

Run:

```bash
npm test -- --run src/lib/server/a2a-remote.test.ts
npm test
```

Expected: both PASS.

- [x] **Step 8: Commit Task 3**

```bash
git add src/lib/agent/types.ts src/lib/server/a2a-remote.ts src/lib/server/a2a-remote.test.ts
git commit -m "feat: delegate to A2A v0.3 agents"
```

### Task 4: Align documentation and run final verification

**Files:**
- Modify: `WALKTHROUGH.md`
- Modify: `docs/superpowers/plans/2026-07-14-uipath-a2a-v03-compatibility.md`

**Interfaces:**
- Documents: v0.3 and v1.0 JSON-RPC discovery, request selection, and current streaming behavior.

- [x] **Step 1: Update implementation-aligned walkthrough text**

Correct statements that describe the client as v1.0-only or direct-chat-only
unary. Explain that JSON-RPC remains the implemented binding, but method,
message, part, configuration, and header shapes now follow the discovered A2A
version. Add the verified UiPath v0.3 packet as a compact example and retain
HTTP+JSON as unimplemented.

- [x] **Step 2: Run documentation checks and full verification**

Run:

```bash
rg -n "v0\.3|message/send|acceptedOutputModes|supportedInterfaces|preferredTransport" WALKTHROUGH.md
npm test
npm run lint
npm run build
git diff --check
git status --short
```

Expected: documentation hits show both card generations; all commands pass;
only intended files are modified.

- [x] **Step 3: Mark this plan complete and commit documentation**

Change completed checkboxes to `[x]`, then run:

```bash
git add WALKTHROUGH.md docs/superpowers/plans/2026-07-14-uipath-a2a-v03-compatibility.md
git commit -m "docs: explain A2A version compatibility"
```

- [x] **Step 4: Re-run fresh completion verification**

Run:

```bash
npm test
npm run lint
npm run build
git diff --check
git status --short --branch
```

Expected: all tests, lint, and build pass; no uncommitted changes remain on the
implementation branch.
