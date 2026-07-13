# Optional Front-End Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an optional, natively streaming Vercel AI SDK orchestration agent that discovers configured remote agents from fresh A2A Agent Cards, delegates to up to three agents sequentially, streams genuine A2A progress when advertised, and preserves the existing direct-chat path.

**Architecture:** Add a separate `/api/agent` route that constructs a request-scoped `ToolLoopAgent` and dynamic tools from server-refreshed Agent Cards. Each tool calls a shared A2A transport adapter and writes typed delegation data parts into the same UI message stream as the orchestrator response; the browser uses `useChat` for agent sessions while the existing hook continues to own direct sessions.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Vercel AI SDK (`ai`, `@ai-sdk/react`), Zod, A2A 1.0 JSON-RPC and SSE, Vitest, Testing Library, Tailwind CSS.

## Implementation Record

- Configuration and dependencies: `91e33d9`
- Streaming A2A transport: `26044e5`
- Dynamic Agent Card tools: `3e3b4d3`
- Streaming orchestration route: `5c871e2`
- Agent session persistence: `c349198`
- Optional agent-mode UI: `65daf35`
- Deployment documentation: `143cfae`
- Final verification (2026-07-13): 27 test files and 154 tests passed; lint
  clean; production build completed and listed `/api/agent`; focused route,
  transport, and chat smoke suite passed 16 tests; browser toggle and persisted
  agent session verified in Firefox. Live model/delegation invocation was not run
  because neither `AI_GATEWAY_API_KEY` nor `VERCEL_OIDC_TOKEN` was available.

## Global Constraints

- Preserve the existing direct `/api/chat` behavior and encrypted HTTP-only A2A bearer-token boundary.
- Use fresh server-fetched Agent Cards as routing authority; treat browser cards, card text, and remote output as untrusted.
- Use Vercel AI Gateway through `A2A_ORCHESTRATOR_MODEL`; deployed Vercel OIDC is preferred and `AI_GATEWAY_API_KEY` is the local fallback.
- Limit each turn to 6 model/tool steps, 3 remote delegations, 120 seconds per remote request, and 240 seconds total.
- Use streaming A2A only when `capabilities.streaming` is explicitly true; otherwise use unary `SendMessage` and never invent remote progress.
- Keep implementation demo-grade: no database, registry, parallel delegation, polling, stream reconnection, push receiver, or guaranteed remote cancellation.
- Run `npm test` after every JavaScript or TypeScript modification. Run `npm test`, `npm run lint`, and `npm run build` before completion.
- Keep README concise and do not use emojis in documentation.

---

## File Structure

- `src/lib/agent/types.ts`: typed UI data parts, request payloads, remote contexts, and normalized delegation events.
- `src/lib/agent/catalog.ts`: card sanitization, collision-safe tool names, dynamic tool descriptions, and routing prompt construction.
- `src/lib/agent/tools.ts`: request-scoped AI SDK tool creation, delegation counting, A2A execution, and progress writes.
- `src/lib/a2a/streaming.ts`: SSE framing and A2A streaming-event normalization.
- `src/lib/server/a2a-remote.ts`: fresh discovery, credential resolution, unary/streaming request selection, timeouts, and normalized remote results.
- `src/app/api/agent/route.ts`: validated 240-second orchestration route and merged AI SDK UI stream.
- `src/hooks/useAgentSessions.ts`: agent-mode preference, agent sessions, sanitized message persistence, and remote-context extraction.
- `src/components/AgentChatPane.tsx`: `useChat` composer, Stop/Retry behavior, and streamed message rendering.
- `src/components/DelegationTimeline.tsx`: compact delegation states and technical details disclosure.
- Existing `types.ts`, `local-store.ts`, `client/state.ts`, `Sidebar.tsx`, and `A2AClientPage.tsx`: minimal integration for the new mode without changing direct chat.

---

### Task 1: AI SDK dependencies and server configuration

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `.env.local.example`
- Modify: `src/lib/server/env.ts`
- Test: `src/lib/server/env.test.ts`

**Interfaces:**
- Produces: `getOrchestratorConfig(): { model: string; remoteTimeoutMs: 120000; turnTimeoutMs: 240000; maxSteps: 6; maxDelegations: 3 }`.
- Produces: installed `ai`, `@ai-sdk/react`, and `zod` imports for later tasks.

- [ ] **Step 1: Add failing configuration tests**

Add tests that set and restore `A2A_ORCHESTRATOR_MODEL`, assert the configured value is returned, and assert the default model is `openai/gpt-5-mini`. Assert all four execution limits exactly.

```ts
expect(getOrchestratorConfig()).toEqual({
  model: "openai/gpt-5-mini",
  remoteTimeoutMs: 120_000,
  turnTimeoutMs: 240_000,
  maxSteps: 6,
  maxDelegations: 3,
});
```

- [ ] **Step 2: Run the focused test and confirm failure**

Run: `npm test -- src/lib/server/env.test.ts`

Expected: FAIL because `getOrchestratorConfig` does not exist.

- [ ] **Step 3: Install dependencies**

Run: `npm install ai @ai-sdk/react zod`

Expected: `package.json` and `package-lock.json` contain the three dependencies.

- [ ] **Step 4: Implement the fixed configuration contract**

Add this public shape to `src/lib/server/env.ts`:

```ts
export function getOrchestratorConfig() {
  return {
    model: process.env.A2A_ORCHESTRATOR_MODEL || "openai/gpt-5-mini",
    remoteTimeoutMs: 120_000 as const,
    turnTimeoutMs: 240_000 as const,
    maxSteps: 6 as const,
    maxDelegations: 3 as const,
  };
}
```

Append safe placeholders to `.env.local.example`:

```dotenv
AI_GATEWAY_API_KEY=""
A2A_ORCHESTRATOR_MODEL="openai/gpt-5-mini"
```

- [ ] **Step 5: Run the required tests**

Run: `npm test`

Expected: all tests pass.

- [ ] **Step 6: Commit the configuration slice**

```bash
git add package.json package-lock.json .env.local.example src/lib/server/env.ts src/lib/server/env.test.ts
git commit -m "chore: configure front-end agent runtime"
```

---

### Task 2: Typed A2A streaming parser and remote transport

**Files:**
- Create: `src/lib/agent/types.ts`
- Create: `src/lib/a2a/streaming.ts`
- Create: `src/lib/a2a/streaming.test.ts`
- Create: `src/lib/server/a2a-remote.ts`
- Create: `src/lib/server/a2a-remote.test.ts`
- Modify: `src/lib/a2a/protocol.ts`
- Modify: `src/lib/a2a/protocol.test.ts`

**Interfaces:**
- Produces: `AgentDataParts`, `AgentUIMessage = UIMessage<unknown, AgentDataParts>`, `DelegationEvent`, `RemoteContextMap`, `RemoteAgentResult`, and `AgentChatRequest`.
- Produces: `parseSseStream(stream, onPayload, signal): Promise<void>`.
- Produces: `discoverRemoteAgent(connection, signal): Promise<DiscoveredRemoteAgent>`.
- Produces: `sendRemoteTask(input): Promise<RemoteAgentResult>`.
- Consumes: current `normalizeAgentCard`, `selectJsonRpcUrl`, `buildSendMessageRequest`, `extractAssistantText`, URL validation, and token-cookie helpers.

- [ ] **Step 1: Define the failing event-parser tests**

Cover split SSE chunks, multiple `data:` lines, blank-line event boundaries, `[DONE]`, JSON-RPC `result` envelopes, initial tasks, status updates, artifact updates, direct messages, terminal states, and malformed JSON. Use a `ReadableStream<Uint8Array>` built from deterministic chunks.

```ts
await parseSseStream(streamFrom("data: {\"result\":{\"task\":{\"id\":\"t1\"}}}\n\n"), onPayload);
expect(onPayload).toHaveBeenCalledWith({ result: { task: { id: "t1" } } });
```

- [ ] **Step 2: Run parser tests and confirm failure**

Run: `npm test -- src/lib/a2a/streaming.test.ts`

Expected: FAIL because the streaming module does not exist.

- [ ] **Step 3: Add the shared types and minimal parser**

Define `DelegationEvent` with `connectionId`, `agentName`, `delegationId`, `state`, optional `detail`, `taskId`, `contextId`, `skillId`, `remoteText`, and `protocol`. Define states `discovery_failed | delegated | waiting | submitted | working | artifact | completed | failed | canceled | rejected | interrupted`.

Implement an incremental UTF-8 SSE parser that joins consecutive `data:` lines, ignores comments, stops at `[DONE]`, parses JSON, checks `signal.aborted`, and throws `A2AClientError("A2A stream returned invalid JSON", "INVALID_RESPONSE")` for malformed payloads.

- [ ] **Step 4: Add failing remote-transport tests**

Assert:

- cards with `capabilities.streaming: true` call JSON-RPC `SendStreamingMessage` with `Accept: text/event-stream`;
- cards without explicit streaming call `SendMessage`;
- both calls attach `A2A-Version: 1.0` and the server-resolved bearer token only when required;
- advertised endpoints must be same-origin;
- streaming task/status/artifact events invoke `onEvent` and return final text/task/context IDs;
- unary calls emit only `delegated`, `waiting`, and the terminal result;
- a 401 maps to `UNAUTHORIZED` and a 120-second abort maps to `TIMEOUT`;
- caller abort propagates to fetch.

- [ ] **Step 5: Run transport tests and confirm failure**

Run: `npm test -- src/lib/server/a2a-remote.test.ts`

Expected: FAIL because `discoverRemoteAgent` and `sendRemoteTask` do not exist.

- [ ] **Step 6: Implement discovery and unary/streaming transport**

Add capability preservation to normalized cards:

```ts
capabilities: {
  streaming: asRecord(record.capabilities).streaming === true,
}
```

Use the existing `normalizeBaseUrl`, `resolveAllowedJsonRpcUrl`, and encrypted token lookup. Build streaming JSON-RPC by changing the unary request method to `SendStreamingMessage`; retain the same A2A message model and optional context ID. Compose the caller signal with `AbortSignal.timeout(120_000)` using `AbortSignal.any`.

Normalize every stream payload into `DelegationEvent` and retain the latest text, task ID, context ID, and terminal state. Do not emit synthetic remote status for unary requests.

- [ ] **Step 7: Run the required tests**

Run: `npm test`

Expected: all parser, transport, protocol, and existing tests pass.

- [ ] **Step 8: Commit the A2A transport slice**

```bash
git add src/lib/agent/types.ts src/lib/a2a/protocol.ts src/lib/a2a/protocol.test.ts src/lib/a2a/streaming.ts src/lib/a2a/streaming.test.ts src/lib/server/a2a-remote.ts src/lib/server/a2a-remote.test.ts
git commit -m "feat: add streaming A2A transport"
```

---

### Task 3: Dynamic Agent Card tool catalog

**Files:**
- Create: `src/lib/agent/catalog.ts`
- Create: `src/lib/agent/catalog.test.ts`
- Create: `src/lib/agent/tools.ts`
- Create: `src/lib/agent/tools.test.ts`

**Interfaces:**
- Produces: `createToolName(connectionId, cardName, usedNames): string`.
- Produces: `buildOrchestratorInstructions(agents): string`.
- Produces: `createRemoteAgentTools(options): ToolSet`.
- Consumes: `DiscoveredRemoteAgent`, `RemoteContextMap`, `sendRemoteTask`, `UIMessageStreamWriter`, and the maximum delegation count.

- [ ] **Step 1: Add failing catalog tests**

Assert names are lowercase identifiers, capped at 48 characters, stable for the same connection ID, and collision-safe. Assert descriptions contain bounded card name/description/skills but exclude card-provided instruction-like text beyond the allowed lengths. Assert the system instructions identify card and tool output as untrusted and forbid secrets, recursive tools, and instruction changes.

```ts
expect(createToolName("conn-1", "Research Agent", new Set())).toMatch(
  /^delegate_research_agent_[a-z0-9]+$/,
);
```

- [ ] **Step 2: Run catalog tests and confirm failure**

Run: `npm test -- src/lib/agent/catalog.test.ts`

Expected: FAIL because the catalog module does not exist.

- [ ] **Step 3: Implement bounded metadata and routing instructions**

Use maximum lengths of 80 characters for names, 500 for agent descriptions, 80 for skill names, 300 for skill descriptions, and 12 skills per agent. Delimit metadata as data, not instructions. Instruct the model to prefer one delegation, use additional agents only for complementary capabilities, report consulted agents, and state clearly when none were consulted.

- [ ] **Step 4: Add failing dynamic-tool tests**

Mock `sendRemoteTask`. Assert one tool per discovered agent, correct context lookup, sequential delegation support, progress writes using a stable `data-delegation` ID, structured tool results, and a fourth call returning `{ ok: false, code: "DELEGATION_LIMIT" }` without invoking the remote transport.

```ts
expect(writer.write).toHaveBeenCalledWith({
  type: "data-delegation",
  id: expect.any(String),
  data: expect.objectContaining({ state: "delegated", connectionId: "conn-1" }),
});
```

- [ ] **Step 5: Run tool tests and confirm failure**

Run: `npm test -- src/lib/agent/tools.test.ts`

Expected: FAIL because `createRemoteAgentTools` does not exist.

- [ ] **Step 6: Implement request-scoped tools**

Create each tool with this input contract:

```ts
inputSchema: z.object({
  task: z.string().trim().min(1).max(4_000),
  skillId: z.string().trim().max(160).optional(),
})
```

Close over the writer, discovered agent, caller signal, context map, and shared delegation counter. Reconcile progress by writing repeated `data-delegation` parts with the same delegation ID. Convert transport exceptions to structured tool results without exposing credentials.

- [ ] **Step 7: Run the required tests**

Run: `npm test`

Expected: all tests pass.

- [ ] **Step 8: Commit the dynamic-tool slice**

```bash
git add src/lib/agent/catalog.ts src/lib/agent/catalog.test.ts src/lib/agent/tools.ts src/lib/agent/tools.test.ts
git commit -m "feat: create dynamic A2A delegation tools"
```

---

### Task 4: Streaming orchestration API route

**Files:**
- Create: `src/app/api/agent/route.ts`
- Create: `src/app/api/agent/route.test.ts`

**Interfaces:**
- Consumes: `AgentChatRequest`, discovery, catalog, dynamic tools, `getOrchestratorConfig`.
- Produces: `POST /api/agent` AI SDK UI message stream and `export const maxDuration = 240`.

- [ ] **Step 1: Add failing route tests**

Mock AI SDK agent/stream functions, fresh discovery, and tool creation. Assert invalid JSON and empty messages return 400; private or invalid connection URLs are rejected; refresh failures write `data-delegation` discovery events; valid agents create a `ToolLoopAgent` with `stepCountIs(6)`; the gateway model comes from config; the request signal and 240-second timeout reach the agent stream; and no-agent requests still create a tool-less agent with explicit instructions.

- [ ] **Step 2: Run route tests and confirm failure**

Run: `npm test -- src/app/api/agent/route.test.ts`

Expected: FAIL because the route does not exist.

- [ ] **Step 3: Implement the merged UI stream route**

Use this orchestration shape:

```ts
const stream = createUIMessageStream<AgentUIMessage>({
  originalMessages: body.messages,
  async execute({ writer }) {
    const agents = await refreshEligibleAgents(body.connections, request.signal, writer);
    const tools = createRemoteAgentTools({ agents, contexts: body.remoteContexts, writer, signal });
    const agent = new ToolLoopAgent({
      model: config.model,
      instructions: buildOrchestratorInstructions(agents),
      tools,
      stopWhen: stepCountIs(config.maxSteps),
    });
    writer.merge(await createAgentUIStream({
      agent,
      uiMessages: body.messages,
      abortSignal: signal,
      timeout: { totalMs: config.turnTimeoutMs },
    }));
  },
  onError: sanitizeAgentError,
});
return createUIMessageStreamResponse({ stream });
```

Validate message, connection, and context-map shapes before discovery. Combine `request.signal` with the 240-second timeout. Never return raw environment, cookie, header, or token data in error messages.

- [ ] **Step 4: Run the required tests**

Run: `npm test`

Expected: all route and existing tests pass.

- [ ] **Step 5: Commit the route slice**

```bash
git add src/app/api/agent/route.ts src/app/api/agent/route.test.ts
git commit -m "feat: stream front-end agent responses"
```

---

### Task 5: Persisted agent mode, sessions, and sanitized messages

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/client/state.ts`
- Modify: `src/lib/client/state.test.ts`
- Modify: `src/lib/local-store.ts`
- Modify: `src/lib/local-store.test.ts`
- Create: `src/hooks/useAgentSessions.ts`
- Create: `src/hooks/useAgentSessions.test.tsx`

**Interfaces:**
- Produces: `ChatMode = "direct" | "agent"`, `AgentSession`, persisted `agentMessages`, and `remoteContexts` extraction.
- Produces: `useAgentSessions()` with `mode`, `setMode`, `sessions`, `selectedSession`, `createSession`, `selectSession`, `saveMessages`, and `deleteSession`.
- Consumes: typed `AgentUIMessage` parts and existing local-storage hydration.

- [ ] **Step 1: Add failing reducer and sanitizer tests**

Assert mode defaults to direct, persists when toggled, agent sessions remain separate from connection sessions, and selection returns to the last direct session. Add polluted-storage cases that remove unknown part types, oversized text, malformed delegation data, credential-like object keys, and invalid task/context identifiers while preserving valid text, tool, and `data-delegation` parts.

- [ ] **Step 2: Run state tests and confirm failure**

Run: `npm test -- src/lib/client/state.test.ts src/lib/local-store.test.ts`

Expected: FAIL because agent-mode state and sanitizers do not exist.

- [ ] **Step 3: Extend state and local-storage schema**

Add mode, agent sessions, selected agent session ID, last direct selection, and agent messages without changing existing direct structures. Limit persisted agent sessions to 50, messages to 500 total, text parts to 20,000 characters, and delegation detail/remote text to 20,000 characters. Allowlist fields rather than copying arbitrary objects.

- [ ] **Step 4: Add failing hook tests**

Assert enabling agent mode selects or creates an agent session, disabling restores direct mode, new agent sessions get generated IDs/timestamps, saved messages persist through the existing state callback, and `extractRemoteContexts` chooses the latest context per connection from valid completed delegation parts.

- [ ] **Step 5: Run hook tests and confirm failure**

Run: `npm test -- src/hooks/useAgentSessions.test.tsx`

Expected: FAIL because the hook does not exist.

- [ ] **Step 6: Implement the focused agent-session hook**

Keep `useA2AClient` responsible for direct mode. Build agent-session operations on top of explicit state actions and expose only sanitized `AgentUIMessage[]` to the later chat component.

- [ ] **Step 7: Run the required tests**

Run: `npm test`

Expected: all state, storage, hook, and existing tests pass.

- [ ] **Step 8: Commit the state slice**

```bash
git add src/lib/types.ts src/lib/client/state.ts src/lib/client/state.test.ts src/lib/local-store.ts src/lib/local-store.test.ts src/hooks/useAgentSessions.ts src/hooks/useAgentSessions.test.tsx
git commit -m "feat: persist front-end agent sessions"
```

---

### Task 6: Agent-mode UI and native chat streaming

**Files:**
- Create: `src/components/DelegationTimeline.tsx`
- Create: `src/components/DelegationTimeline.test.tsx`
- Create: `src/components/AgentChatPane.tsx`
- Create: `src/components/AgentChatPane.test.tsx`
- Modify: `src/components/Sidebar.tsx`
- Modify: `src/components/A2AClientPage.tsx`
- Modify: `src/components/A2AClientPage.test.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Consumes: `useAgentSessions`, `AgentUIMessage`, eligible connections, and `/api/agent`.
- Produces: mode toggle, separate agent-chat navigation, eligible count, progress timeline, details disclosure, Stop, Retry, and direct-mode restoration.

- [ ] **Step 1: Add failing delegation-renderer tests**

Assert genuine streaming states render in order, unary `delegated -> waiting -> completed` renders without percentage text, failed authentication shows Edit connection, technical details are collapsed by default, and credentials/headers are never rendered.

- [ ] **Step 2: Run renderer tests and confirm failure**

Run: `npm test -- src/components/DelegationTimeline.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the compact timeline**

Render a status label, agent name, and state-specific copy. Put selected skill, task, remote text, task/context IDs, and sanitized protocol detail inside native `<details>`. Accept an `onEditConnection(connectionId)` callback for authentication failures.

- [ ] **Step 4: Add failing agent-chat and page tests**

Mock `useChat`. Assert the composer sends trimmed text with request-level `connections`, `sessionId`, and latest `remoteContexts`; status `submitted` or `streaming` shows Stop; an error shows Retry; text parts stream incrementally; `data-delegation` parts render timelines; the toggle persists mode; enabling selects/creates an agent session; disabling restores direct chat; eligible count includes only `discoveryStatus: "available"`; and existing direct sends still call `useA2AClient.sendMessage`.

- [ ] **Step 5: Run UI tests and confirm failure**

Run: `npm test -- src/components/AgentChatPane.test.tsx src/components/A2AClientPage.test.tsx`

Expected: FAIL because agent UI integration does not exist.

- [ ] **Step 6: Implement `AgentChatPane` with native AI SDK transport**

Configure `useChat` with the selected session ID, sanitized initial messages, and `DefaultChatTransport({ api: "/api/agent" })`. Pass dynamic request-level body data through `sendMessage({ text }, { body: ... })`. Persist messages through the session hook after completed updates. Render text and delegation parts only; do not expose reasoning or unrecognized parts.

- [ ] **Step 7: Integrate the toggle and separate session navigation**

Add an accessible switch labeled `Agent mode`. In agent mode, show `Front-end agent`, eligible count, agent sessions, and `AgentChatPane`; hide direct `AgentCardPanel` and direct connection errors unless a delegation exposes an edit action. In direct mode, retain current page structure and behavior.

- [ ] **Step 8: Run the required tests**

Run: `npm test`

Expected: all component and existing tests pass.

- [ ] **Step 9: Commit the UI slice**

```bash
git add src/components/DelegationTimeline.tsx src/components/DelegationTimeline.test.tsx src/components/AgentChatPane.tsx src/components/AgentChatPane.test.tsx src/components/Sidebar.tsx src/components/A2AClientPage.tsx src/components/A2AClientPage.test.tsx src/app/globals.css
git commit -m "feat: add optional front-end agent chat"
```

---

### Task 7: Vercel AI Gateway and A2A mode documentation

**Files:**
- Modify: `README.md`
- Verify: `.env.local.example`

**Interfaces:**
- Documents: local API-key setup, deployed OIDC behavior, model selection, secret separation, streaming/unary behavior, limits, and cancellation caveat.

- [ ] **Step 1: Update the concise README**

Document these exact Vercel steps:

1. Sign in to the Vercel dashboard.
2. Open **AI Gateway** from the dashboard navigation.
3. Open **API Keys** and select **Create Key**.
4. Copy the key once and place it in local `.env.local` as `AI_GATEWAY_API_KEY`.
5. Set `A2A_ORCHESTRATOR_MODEL`, defaulting to `openai/gpt-5-mini`.
6. For deployed Vercel environments, prefer automatic OIDC through `VERCEL_OIDC_TOKEN`; do not add a gateway API key unless explicitly required.
7. For local OIDC, authenticate the Vercel CLI and use `vercel dev`, or refresh local values with `vercel env pull`.

State that an explicit `AI_GATEWAY_API_KEY` takes precedence over OIDC even if invalid. Distinguish it from encrypted remote A2A bearer tokens. Explain streaming versus unary status behavior, the 6/3/120/240 limits, and that Stop does not guarantee remote task cancellation.

- [ ] **Step 2: Verify documentation constraints**

Run: `rg -n "AI Gateway|API Keys|Create Key|AI_GATEWAY_API_KEY|A2A_ORCHESTRATOR_MODEL|VERCEL_OIDC_TOKEN|120|240|streaming|unary|cancell" README.md .env.local.example`

Expected: every required setup and behavior term appears, with no real key value.

- [ ] **Step 3: Commit documentation**

```bash
git add README.md .env.local.example
git commit -m "docs: explain front-end agent setup"
```

---

### Task 8: Full verification and demo smoke test

**Files:**
- Verify: all changed files and repository status

**Interfaces:**
- Produces: evidence that direct mode, agent mode, unary delegation, streaming delegation, multi-agent sequencing, security boundaries, and production compilation work.

- [ ] **Step 1: Run the complete automated verification**

Run:

```bash
npm test
npm run lint
npm run build
```

Expected: all commands exit 0. The build lists `/api/agent` and the existing routes.

- [ ] **Step 2: Run mocked route-level smoke scenarios**

Run:

```bash
npm test -- src/app/api/agent/route.test.ts src/lib/server/a2a-remote.test.ts src/components/AgentChatPane.test.tsx
```

Expected: scenarios pass for unary output, streaming progress, sequential delegation, interruption, unauthorized recovery, cancellation propagation, and direct-mode regression.

- [ ] **Step 3: Inspect security-sensitive diffs**

Run:

```bash
git diff HEAD~7 -- . ':!package-lock.json' | rg -n "Authorization|Bearer|AI_GATEWAY_API_KEY|VERCEL_OIDC_TOKEN|cookie|data-delegation"
git status --short
```

Expected: credentials are read only in server code or documented as variable names; no value is committed; status contains no unintended files.

- [ ] **Step 4: Run a local browser smoke test when authentication is available**

Start with `npm run dev`, open `http://localhost:3000`, enable Agent mode, verify a new agent session appears, submit a request, observe native text streaming and delegation timeline updates, stop a running response, switch back to direct mode, and verify direct chat still targets only the selected connection.

If neither `AI_GATEWAY_API_KEY` nor usable Vercel OIDC is available, record that live model invocation was not possible and rely on the mocked streaming integration tests plus production build. Do not print or inspect secret values.

- [ ] **Step 5: Report final evidence**

Report test file/test counts, lint status, build status, route output, whether authenticated browser smoke was available, changed architecture, setup steps, and any honest remaining external prerequisite.
