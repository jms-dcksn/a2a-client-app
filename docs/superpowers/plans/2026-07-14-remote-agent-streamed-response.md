# Remote Agent Streamed Response Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Render each UiPath A2A remote agent's streaming Markdown response in a separately named chat card between its delegation progress and any front-end-agent response.

**Architecture:** Normalize remote response chunks at the A2A transport boundary, assemble them into a bounded cumulative string in the remote-agent tool, and reconcile a stable `data-remote-response` AI SDK data part alongside the existing delegation part. Render assistant parts as independent cards, using a dedicated safe Markdown component for remote output and a separately labeled card for front-end-agent text.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, AI SDK 7 UI message streams, Vitest, Testing Library, `react-markdown`, and `remark-gfm`.

## Global Constraints

- Keep the existing delegation progress bar and raw-event disclosures.
- Label remote output with the fresh Agent Card name and front-end output with `Front-end agent`.
- Reconcile streamed remote output in place with a stable part ID.
- Support cumulative snapshots and delta chunks without duplicating text.
- Render GitHub-flavored Markdown without enabling raw HTML.
- Keep partial output visible after a remote failure; do not render empty response cards.
- Preserve older saved agent sessions and bound all persisted remote-response fields.
- Do not change direct-chat rendering or remote-agent routing.
- Run `npm test` after every JavaScript or TypeScript modification.

---

### Task 1: Normalize and assemble remote response chunks

**Files:**
- Create: `src/lib/a2a/response-text.ts`
- Create: `src/lib/a2a/response-text.test.ts`
- Modify: `src/lib/server/a2a-remote.ts`
- Test: `src/lib/server/a2a-remote.test.ts`

**Interfaces:**
- Produces: `appendRemoteResponseText(current: string, next: string, append?: boolean): string`.
- Produces on normalized delegation events: optional `responseText` and `responseAppend` fields distinct from progress `detail`.
- Consumed by Task 2 to create cumulative remote-response stream parts.

- [x] **Step 1: Write failing response-text assembly tests**

```ts
expect(appendRemoteResponseText("Hello", "Hello world")).toBe("Hello world");
expect(appendRemoteResponseText("Hello", " world")).toBe("Hello world");
expect(appendRemoteResponseText("Hello", "Hello")).toBe("Hello");
expect(appendRemoteResponseText("Hello", " world", true)).toBe("Hello world");
expect(appendRemoteResponseText("Hello", "Replacement", false)).toBe("Replacement");
expect(appendRemoteResponseText("Hello", "")).toBe("Hello");
```

- [x] **Step 2: Run the focused test and verify RED**

Run: `npm test -- src/lib/a2a/response-text.test.ts`

Expected: FAIL because `response-text.ts` does not exist.

- [x] **Step 3: Implement bounded snapshot/delta assembly**

```ts
export const REMOTE_RESPONSE_TEXT_LIMIT = 20_000;

export function appendRemoteResponseText(
  current: string,
  next: string,
  append?: boolean,
): string {
  if (!next || next === current) return current.slice(0, REMOTE_RESPONSE_TEXT_LIMIT);
  const combined = append === false
    ? next
    : append === true
      ? `${current}${next}`
      : next.startsWith(current)
        ? next
        : `${current}${next}`;
  return combined.slice(0, REMOTE_RESPONSE_TEXT_LIMIT);
}
```

- [x] **Step 4: Run the focused test, then the required full suite**

Run: `npm test -- src/lib/a2a/response-text.test.ts`

Expected: PASS.

Run: `npm test`

Expected: all existing and new tests pass.

- [x] **Step 5: Write failing transport tests for UiPath v0.3 status and artifact text**

Extend `a2a-remote.test.ts` so a working `status-update` exposes its message as
`responseText`, and an `artifact-update` exposes its text plus the protocol
`append` flag. Assert lifecycle `detail` no longer carries response tokens.

- [x] **Step 6: Run the transport test and verify RED**

Run: `npm test -- src/lib/server/a2a-remote.test.ts`

Expected: FAIL because normalized events do not expose response fields.

- [x] **Step 7: Add response fields to the event contract and parser**

Add optional `responseText?: string` and `responseAppend?: boolean` to
`DelegationEvent`. In `parseStreamingEvent`, map `status.message` text to
`responseText`; map artifact text to `responseText`; and read an artifact
update's boolean `append`. Keep task IDs, context IDs, state, and raw-event
capture unchanged.

- [x] **Step 8: Run the transport test, then the required full suite**

Run: `npm test -- src/lib/server/a2a-remote.test.ts`

Expected: PASS.

Run: `npm test`

Expected: all tests pass.

- [x] **Step 9: Commit Task 1**

```bash
git add src/lib/a2a/response-text.ts src/lib/a2a/response-text.test.ts src/lib/agent/types.ts src/lib/server/a2a-remote.ts src/lib/server/a2a-remote.test.ts
git commit -m "feat: assemble streamed remote response text"
```

### Task 2: Stream and persist named remote-response parts

**Files:**
- Modify: `src/lib/agent/types.ts`
- Modify: `src/lib/agent/tools.ts`
- Test: `src/lib/agent/tools.test.ts`
- Modify: `src/lib/local-store.ts`
- Test: `src/lib/local-store.test.ts`

**Interfaces:**
- Consumes: `appendRemoteResponseText` and normalized `responseText` / `responseAppend` from Task 1.
- Produces: `RemoteAgentResponse` with `delegationId`, `connectionId`, `agentName`, `text`, and `state`.
- Produces: typed `data-remote-response` UI parts reconciled using ID `response-${delegationId}`.

- [x] **Step 1: Write failing tool-stream tests**

Make the mocked remote stream emit delta and cumulative response updates. Assert
the writer receives stable `data-remote-response` updates whose text progresses
from `Hello` to `Hello world`, followed by `state: "complete"`. Add a failure
case asserting retained partial text is written with `state: "failed"`.

- [x] **Step 2: Run the tool test and verify RED**

Run: `npm test -- src/lib/agent/tools.test.ts`

Expected: FAIL because no remote-response data part is written.

- [x] **Step 3: Implement the typed stable stream part**

```ts
export interface RemoteAgentResponse {
  delegationId: string;
  connectionId: string;
  agentName: string;
  text: string;
  state: "streaming" | "complete" | "failed";
}

export interface AgentDataParts extends Record<string, unknown> {
  delegation: DelegationEvent;
  "remote-response": RemoteAgentResponse;
}
```

Within each tool execution, retain cumulative response text. For every non-empty
response update, assemble it and write `data-remote-response` with stable ID
`response-${delegationId}`. Mark the retained response complete after a
successful remote result, and failed in `catch` without creating an empty part.

- [x] **Step 4: Run the tool test, then the required full suite**

Run: `npm test -- src/lib/agent/tools.test.ts`

Expected: PASS.

Run: `npm test`

Expected: all tests pass.

- [x] **Step 5: Write failing local-storage sanitizer tests**

Add a valid `data-remote-response` part and polluted cases with missing IDs,
empty text, oversized fields, and extra credential-shaped data. Assert valid
fields survive with existing size limits and invalid parts are dropped. Retain
coverage for legacy `data-delegation.remoteText` loading.

- [x] **Step 6: Run the sanitizer test and verify RED**

Run: `npm test -- src/lib/local-store.test.ts`

Expected: FAIL because the new part is currently removed during hydration.

- [x] **Step 7: Implement bounded remote-response sanitization**

Add `sanitizeRemoteAgentResponse`, require non-empty bounded IDs, agent name,
text, and a valid state, and add the `data-remote-response` branch to
`sanitizeAgentPart`. Return only the five approved fields.

- [x] **Step 8: Run the sanitizer test, then the required full suite**

Run: `npm test -- src/lib/local-store.test.ts`

Expected: PASS.

Run: `npm test`

Expected: all tests pass.

- [x] **Step 9: Commit Task 2**

```bash
git add src/lib/agent/types.ts src/lib/agent/tools.ts src/lib/agent/tools.test.ts src/lib/local-store.ts src/lib/local-store.test.ts
git commit -m "feat: stream named remote agent response parts"
```

### Task 3: Render remote Markdown and separate response ownership

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/components/RemoteAgentResponse.tsx`
- Create: `src/components/RemoteAgentResponse.test.tsx`
- Modify: `src/components/AgentChatPane.tsx`
- Test: `src/components/AgentChatPane.test.tsx`
- Modify: `src/components/DelegationTimeline.tsx`
- Test: `src/components/DelegationTimeline.test.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Consumes: typed `data-remote-response` parts from Task 2.
- Produces: `RemoteAgentResponseCard({ response }: { response: RemoteAgentResponse })`.
- Produces: independently labeled remote and front-end response articles in part order.

- [x] **Step 1: Install Markdown dependencies**

Run: `npm install react-markdown remark-gfm`

Expected: `package.json` and `package-lock.json` include both dependencies.

- [x] **Step 2: Write failing Markdown card tests**

Render a remote response containing a heading, list, link, table, fenced code,
and raw `<script>` text. Assert the article is labeled `Response from Research
Agent`, Markdown elements render, wide structures have bounded wrappers, and no
script element exists. Assert `state: "failed"` exposes a visible partial-output
status without hiding text.

- [x] **Step 3: Run the component test and verify RED**

Run: `npm test -- src/components/RemoteAgentResponse.test.tsx`

Expected: FAIL because the component does not exist.

- [x] **Step 4: Implement the safe Markdown response card**

Use `ReactMarkdown` with `remarkGfm`, do not add `rehype-raw`, render links with
safe external-link attributes, and provide styled component mappings for
headings, paragraphs, lists, block quotes, tables, and code. Wrap the result in
an `article` labeled with the remote agent name.

- [x] **Step 5: Run the component test, then the required full suite**

Run: `npm test -- src/components/RemoteAgentResponse.test.tsx`

Expected: PASS.

Run: `npm test`

Expected: all tests pass.

- [x] **Step 6: Write failing chat ownership and order tests**

Build one assistant message with a delegation part, a remote-response part, and
a text part. Assert three independent blocks appear in DOM order: progress,
`Response from Research Agent`, then `Front-end agent`. Assert the front-end
text is not inside the remote article.

- [x] **Step 7: Run the chat test and verify RED**

Run: `npm test -- src/components/AgentChatPane.test.tsx`

Expected: FAIL because assistant parts still share one outer bubble and the new
part is not rendered.

- [x] **Step 8: Render assistant parts as independently labeled cards**

Keep user messages in their existing bubble. For assistant messages, map parts
to sibling blocks: `DelegationTimeline`, `RemoteAgentResponseCard`, and a
bounded `article aria-label="Front-end agent"` for non-empty text. Preserve
stream throttling, retry, stop, and session persistence.

- [x] **Step 9: Remove legacy remote response text from technical details**

Delete the `Remote response` row from `DelegationTimeline`; keep task, context,
skill, errors, progress, and raw A2A events unchanged. Update its test to assert
legacy `remoteText` is not visible.

- [x] **Step 10: Add minimal Markdown layout styles**

Add scoped prose rules or component classes that keep paragraphs readable and
make code blocks and tables horizontally scroll inside the card. Do not change
direct-chat styles.

- [x] **Step 11: Run focused tests, then the required full suite**

Run: `npm test -- src/components/RemoteAgentResponse.test.tsx src/components/AgentChatPane.test.tsx src/components/DelegationTimeline.test.tsx`

Expected: PASS.

Run: `npm test`

Expected: all tests pass.

- [x] **Step 12: Commit Task 3**

```bash
git add package.json package-lock.json src/components/RemoteAgentResponse.tsx src/components/RemoteAgentResponse.test.tsx src/components/AgentChatPane.tsx src/components/AgentChatPane.test.tsx src/components/DelegationTimeline.tsx src/components/DelegationTimeline.test.tsx src/app/globals.css
git commit -m "feat: render named remote agent markdown responses"
```

### Task 4: Verify, document, and merge to main

**Files:**
- Modify if required: `README.md`
- Modify: `docs/superpowers/plans/2026-07-14-remote-agent-streamed-response.md`

**Interfaces:**
- Consumes: completed behavior from Tasks 1-3.
- Produces: verified local `main` containing the feature and implementation record.

- [x] **Step 1: Mark completed plan checkboxes and inspect the scoped diff**

Run: `git diff main...HEAD --check`

Expected: no whitespace errors.

Run: `git diff main...HEAD --stat`

Expected: only the planned transport, stream-data, persistence, UI, dependency,
test, and plan files are changed.

- [x] **Step 2: Run full verification on the feature branch**

Run: `npm test`

Expected: all tests pass with zero failures.

Run: `npm run lint`

Expected: exit 0 with no ESLint errors.

Run: `npm run build`

Expected: exit 0 and a successful Next.js production build.

- [x] **Step 3: Commit final plan status or documentation changes**

```bash
git add docs/superpowers/plans/2026-07-14-remote-agent-streamed-response.md README.md
git commit -m "docs: record remote response implementation"
```

Only include `README.md` if setup or user-visible behavior requires a concise
update.

- [x] **Step 4: Merge the feature branch into local main**

From the primary checkout, switch to `main`, merge the feature branch without
rewriting history, and resolve only conflicts caused by the planned files.

- [x] **Step 5: Verify the merged result on main**

Run: `npm test`

Expected: all tests pass with zero failures.

Run: `npm run lint`

Expected: exit 0 with no ESLint errors.

Run: `npm run build`

Expected: exit 0 and a successful Next.js production build.

- [x] **Step 6: Confirm final repository state**

Run: `git status --short --branch`

Expected: `main` is checked out and the worktree is clean.
