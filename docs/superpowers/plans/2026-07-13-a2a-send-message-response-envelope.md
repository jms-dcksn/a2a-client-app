# A2A SendMessage Response Envelope Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Parse assistant text from A2A SDK 1.1.0 `SendMessageResponse` task and message envelopes without breaking direct-task compatibility.

**Architecture:** Keep response compatibility inside `extractAssistantText`. Select `result.task`, `result.message`, or the existing direct `result` payload, then reuse the current artifact, status, and history extraction behavior and add direct message-parts extraction.

**Tech Stack:** TypeScript, Vitest, A2A JSON-RPC

## Global Constraints

- Preserve JSON-RPC error precedence.
- Preserve direct-task response compatibility.
- Keep changes confined to the protocol parser and its tests.

---

### Task 1: Support SDK-wrapped SendMessage responses

**Files:**
- Modify: `src/lib/a2a/protocol.ts:169-208`
- Test: `src/lib/a2a/protocol.test.ts`

**Interfaces:**
- Consumes: `extractAssistantText(response: unknown)` and A2A `SendMessageResponse` JSON objects.
- Produces: `{ text: string; taskId?: string; contextId?: string }` for wrapped tasks, wrapped messages, and legacy direct tasks.

- [x] **Step 1: Add failing wrapped-response tests**

Add tests that call `extractAssistantText` with these payloads and assert the shown results:

```typescript
{
  result: {
    task: {
      id: "task-wrapped",
      contextId: "context-wrapped",
      artifacts: [{ parts: [{ text: "Wrapped artifact text." }] }],
    },
  },
}
// => { text: "Wrapped artifact text.", taskId: "task-wrapped", contextId: "context-wrapped" }

{
  result: {
    task: {
      id: "task-failed",
      status: { message: { parts: [{ text: "Wrapped status text." }] } },
    },
  },
}
// => { text: "Wrapped status text.", taskId: "task-failed" }

{
  result: {
    message: {
      contextId: "context-message",
      parts: [{ text: "Direct response message." }],
    },
  },
}
// => { text: "Direct response message.", contextId: "context-message" }
```

- [x] **Step 2: Run the focused tests and verify RED**

Run: `npm test -- src/lib/a2a/protocol.test.ts`

Expected: the three new tests fail with `A2A response did not include assistant text`.

- [x] **Step 3: Implement minimal envelope selection**

In `extractAssistantText`, select the response payload with:

```typescript
const result = asRecord(root.result ?? response);
const task = asRecord(result.task);
const message = asRecord(result.message);
const payload = Object.keys(task).length > 0 ? task : Object.keys(message).length > 0 ? message : result;
```

After the history fallback, read message parts from the selected payload:

```typescript
const messageText = collectTextParts(payload).join("\n").trim();
if (messageText) {
  return buildAssistantTextResult(messageText, taskId, contextId);
}
```

- [x] **Step 4: Run the focused tests and verify GREEN**

Run: `npm test -- src/lib/a2a/protocol.test.ts`

Expected: all protocol tests pass.

- [x] **Step 5: Run repository verification**

Run: `npm test`

Expected: all tests pass.

Run: `npm run lint`

Expected: ESLint exits successfully.

Run: `npm run build`

Expected: Next.js production build exits successfully.

- [x] **Step 6: Commit the fix**

```bash
git add src/lib/a2a/protocol.ts src/lib/a2a/protocol.test.ts docs/superpowers/plans/2026-07-13-a2a-send-message-response-envelope.md
git commit -m "fix: parse wrapped A2A send message responses"
```
