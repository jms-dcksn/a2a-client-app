# A2A Client Lifecycle Walkthrough Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce a first-principles, code-grounded A2A client lifecycle walkthrough with seven editable Excalidraw diagrams and matching rendered SVG images.

**Architecture:** Add one root walkthrough document supported by paired `.excalidraw` and `.svg` assets under `docs/walkthrough`. Explain the current unary JSON-RPC path end to end, compare it with the server's HTTP+JSON binding and asynchronous delivery options, and keep the proposed client-side chat agent explicitly separated as unplanned future work.

**Tech Stack:** Markdown, Excalidraw JSON version 2, accessible SVG, Next.js App Router source references, A2A SDK 1.1.0 protocol shapes, FastAPI remote-server source references.

## Global Constraints

- Target mixed technical readers and explain A2A from first principles.
- Treat `a2a-client` source and the sibling `a2a-uipath-agent/server.py` as the implementation evidence.
- State clearly that the current client uses unary JSON-RPC `SendMessage`; it does not poll, subscribe, or consume SSE.
- Cover JSON-RPC and HTTP+JSON packet shapes as parallel A2A bindings over HTTP.
- Label streaming, subscription, and polling as supported protocol/server capabilities that the client does not currently implement.
- Keep the future client-side chat agent conceptual and explicitly unplanned.
- Store editable diagrams as `.excalidraw` and embedded images as matching `.svg` files.
- Do not include secrets, bearer-token values, confidential deployment hostnames, or tenant-specific identifiers.
- Do not use emojis in documentation.
- Keep `README.md` changes concise.
- Run `npm test` if any JavaScript or TypeScript file is modified.

## File Structure

- Create `WALKTHROUGH.md`: complete narrative, packet examples, code excerpts, diagram embeds, glossary, and code map.
- Create `docs/walkthrough/01-system-context.excalidraw`: editable system context and trust-boundary source.
- Create `docs/walkthrough/01-system-context.svg`: rendered system context image.
- Create `docs/walkthrough/02-connection-discovery.excalidraw`: editable connection and Agent Card discovery sequence.
- Create `docs/walkthrough/02-connection-discovery.svg`: rendered connection and discovery image.
- Create `docs/walkthrough/03-chat-sequence.excalidraw`: editable end-to-end current chat sequence.
- Create `docs/walkthrough/03-chat-sequence.svg`: rendered current chat sequence image.
- Create `docs/walkthrough/04-packet-anatomy.excalidraw`: editable JSON-RPC versus HTTP+JSON packet comparison.
- Create `docs/walkthrough/04-packet-anatomy.svg`: rendered packet comparison image.
- Create `docs/walkthrough/05-task-events.excalidraw`: editable task lifecycle and wait-model source.
- Create `docs/walkthrough/05-task-events.svg`: rendered task lifecycle image.
- Create `docs/walkthrough/06-state-security.excalidraw`: editable state, credential, and persistence boundaries.
- Create `docs/walkthrough/06-state-security.svg`: rendered state and security image.
- Create `docs/walkthrough/07-future-handoff.excalidraw`: editable future client-agent delegation concept.
- Create `docs/walkthrough/07-future-handoff.svg`: rendered future-work image.
- Modify `README.md`: add one concise link to the walkthrough.

---

### Task 1: Establish the visual system and system boundaries

**Files:**
- Create: `docs/walkthrough/01-system-context.excalidraw`
- Create: `docs/walkthrough/01-system-context.svg`
- Create: `docs/walkthrough/06-state-security.excalidraw`
- Create: `docs/walkthrough/06-state-security.svg`

**Interfaces:**
- Consumes: Color and line-style rules from the approved design spec.
- Produces: The visual vocabulary reused by every later diagram and two complete diagram pairs.

- [ ] **Step 1: Create the system-context Excalidraw source**

Use Excalidraw JSON version 2 with `source: "https://excalidraw.com"`, an empty `files` object, and a white `viewBackgroundColor`. Build four left-to-right boundaries:

1. Blue browser boundary containing `ChatPane`, `useA2AClient`, `localStorage`, and the HTTP-only cookie shown outside browser-readable state.
2. Violet Next.js server boundary containing `/api/connections`, `/api/agent-card`, `/api/chat`, token unsealing, Agent Card normalization, and JSON-RPC request construction.
3. Orange remote A2A server boundary containing public Agent Card route, bearer middleware, JSON-RPC and HTTP+JSON routes, `DefaultRequestHandler`, task store, event queue, and `UiPathAgentExecutor`.
4. Green UiPath services boundary containing OAuth, UiPath chat model, MCP server, and the remote server's internal access token.

Draw the current browser-to-Next.js and Next.js-to-A2A path with solid arrows. Draw the unused HTTP+JSON and SSE/polling possibilities with dashed arrows. Include a small legend defining the four colors and solid/dashed arrow meanings.

- [ ] **Step 2: Create the accessible system-context SVG**

Mirror the Excalidraw composition in a 1600-by-1000 SVG. Include:

```xml
<title id="title">A2A client system context and trust boundaries</title>
<desc id="desc">The browser calls a Next.js credential-bearing proxy, which discovers and invokes a remote A2A server. The remote server delegates work to UiPath-hosted model and MCP services.</desc>
```

Use `role="img" aria-labelledby="title desc"`, arrow markers, readable 16-pixel-or-larger body text, and the approved blue, violet, orange, green, red, solid, and dashed visual semantics.

- [ ] **Step 3: Create the state-and-security Excalidraw source**

Show three storage/security zones:

- Browser-readable: safe connection metadata, raw/normalized Agent Card, sessions, messages, `a2aTaskId`, and `a2aContextId` in React state and `localStorage`.
- Next.js server-readable: encrypted HTTP-only A2A token cookie plus optional default token from environment configuration.
- Remote server-readable: `A2A_BEARER_TOKEN` for caller authentication and a separate cached UiPath OAuth access token for downstream services.

Draw the bearer token entering `/api/connections`, becoming a sealed cookie, and never returning in the safe connection response. Draw the A2A token attached only on the server-to-server request. Explicitly label the A2A bearer token and UiPath OAuth token as different credentials.

- [ ] **Step 4: Create the accessible state-and-security SVG**

Mirror Step 3 with an accessible title and description. Use red outlines only for credential-bearing areas and arrows. Include the exact cookie attributes `HttpOnly`, `SameSite=Lax`, `Secure in production`, and `7-day max age`, plus the base-URL binding check performed when the cookie is read.

- [ ] **Step 5: Validate the first two diagram pairs**

Run:

```bash
node -e 'const fs=require("fs"); for (const f of fs.readdirSync("docs/walkthrough").filter(f=>f.endsWith(".excalidraw"))) { const d=JSON.parse(fs.readFileSync(`docs/walkthrough/${f}`,"utf8")); if(d.type!=="excalidraw"||d.version!==2||!Array.isArray(d.elements)) throw new Error(f); console.log(f,d.elements.length); }'
```

Expected: both `.excalidraw` files print with non-zero element counts and no exception.

Run:

```bash
rg -L 'role="img" aria-labelledby="title desc"' docs/walkthrough/01-system-context.svg docs/walkthrough/06-state-security.svg
rg -L '<title id="title">' docs/walkthrough/01-system-context.svg docs/walkthrough/06-state-security.svg
rg -L '<desc id="desc">' docs/walkthrough/01-system-context.svg docs/walkthrough/06-state-security.svg
```

Expected: no output from all three commands.

- [ ] **Step 6: Visually inspect both SVGs**

Open both SVGs with the local image viewer. Confirm that labels do not overlap, arrows terminate at the intended boundary, the solid current path is visually dominant, and text remains readable at normal document width.

- [ ] **Step 7: Commit the visual foundation**

```bash
git add docs/walkthrough/01-system-context.excalidraw docs/walkthrough/01-system-context.svg docs/walkthrough/06-state-security.excalidraw docs/walkthrough/06-state-security.svg
git commit -m "docs: add A2A system boundary diagrams"
```

### Task 2: Diagram connection discovery and the current chat sequence

**Files:**
- Create: `docs/walkthrough/02-connection-discovery.excalidraw`
- Create: `docs/walkthrough/02-connection-discovery.svg`
- Create: `docs/walkthrough/03-chat-sequence.excalidraw`
- Create: `docs/walkthrough/03-chat-sequence.svg`

**Interfaces:**
- Consumes: Visual vocabulary from Task 1 and the current client route/function names.
- Produces: The two sequence diagrams that anchor the walkthrough's connection and chat chapters.

- [ ] **Step 1: Create the connection-and-discovery Excalidraw source**

Use vertical lifelines for `Reader / browser`, `useA2AClient`, `Next.js /api/connections`, `HTTP-only cookie store`, `Next.js /api/agent-card`, and `Remote A2A server`. Number these messages:

1. User supplies name, base URL, auth mode, and optional bearer token.
2. Browser posts the connection input to `/api/connections`.
3. Server normalizes and validates the base URL.
4. Server seals the token into a base-URL-bound HTTP-only cookie.
5. Server returns only safe connection metadata and `hasToken`.
6. Browser posts safe connection metadata to `/api/agent-card`.
7. Next.js performs public `GET /.well-known/agent-card.json` with a 15-second timeout.
8. Remote server returns Agent Card JSON with capabilities, skills, and supported interfaces.
9. Next.js preserves the raw card and derives the normalized summary.
10. Browser stores the safe card and marks discovery available.

Add failure branches for invalid URL, timeout/non-success response, and invalid JSON object. Note that Agent Card discovery does not attach the A2A bearer token in this implementation.

- [ ] **Step 2: Create the accessible connection-and-discovery SVG**

Mirror Step 1 in a wide sequence diagram. Include compact sample shapes for the safe connection response and the Agent Card's `supportedInterfaces`, but do not use a real hostname or token.

- [ ] **Step 3: Create the current-chat Excalidraw source**

Use lifelines for `Browser UI`, `useA2AClient`, `Next.js /api/chat`, `Agent Card endpoint`, `Remote JSON-RPC endpoint`, `A2A handler/event queue`, `UiPathAgentExecutor`, and `UiPath-backed agent`. Number the complete current path:

1. Create user message and pending assistant placeholder.
2. Post application packet to `/api/chat`.
3. Read server-side bearer token.
4. Re-fetch Agent Card and select same-origin JSON-RPC URL.
5. Build and send A2A 1.0 `SendMessage` with 60-second timeout.
6. Authenticate, parse JSON-RPC, and dispatch `SendMessage`.
7. Create task/context and start the event queue.
8. Emit `SUBMITTED` and `WORKING`.
9. Invoke the UiPath-backed agent and wait.
10. Emit response artifact and `COMPLETED`, or emit `FAILED`.
11. Unary handler assembles the final task.
12. Return a JSON-RPC response.
13. Extract assistant text, task ID, and context ID.
14. Replace the pending browser message and persist safe state.

Place a prominent annotation across steps 5 through 12: `One HTTP request remains open. No client polling or SSE.`

- [ ] **Step 4: Create the accessible current-chat SVG**

Mirror Step 3 and use a shaded vertical wait band from the outgoing A2A request to the final JSON-RPC response. Keep server-internal event arrows visually separate from network arrows so readers cannot mistake them for events delivered to the current client.

- [ ] **Step 5: Validate and inspect the sequence diagrams**

Run the Excalidraw JSON and SVG accessibility commands from Task 1 against all four new files. Expected: valid JSON, non-zero elements, and no missing SVG accessibility markers.

Open both SVGs with the local image viewer. Confirm sequence numbers are ordered, lifeline labels are readable, and the blocking-wait annotation is unambiguous.

- [ ] **Step 6: Commit the lifecycle sequences**

```bash
git add docs/walkthrough/02-connection-discovery.excalidraw docs/walkthrough/02-connection-discovery.svg docs/walkthrough/03-chat-sequence.excalidraw docs/walkthrough/03-chat-sequence.svg
git commit -m "docs: diagram A2A discovery and chat lifecycle"
```

### Task 3: Diagram packet bindings and task delivery models

**Files:**
- Create: `docs/walkthrough/04-packet-anatomy.excalidraw`
- Create: `docs/walkthrough/04-packet-anatomy.svg`
- Create: `docs/walkthrough/05-task-events.excalidraw`
- Create: `docs/walkthrough/05-task-events.svg`

**Interfaces:**
- Consumes: A2A SDK 1.1.0 route and dispatcher behavior plus the current client's protocol helper shapes.
- Produces: The packet and event diagrams used by the protocol deep-dive chapters.

- [ ] **Step 1: Create the packet-anatomy Excalidraw source**

Build a side-by-side comparison with a shared center panel for the logical A2A message.

Left panel, JSON-RPC:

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
      "parts": [{ "text": "Find recent UiPath news" }]
    }
  }
}
```

Right panel, HTTP+JSON:

```json
{
  "message": {
    "messageId": "message-1",
    "contextId": "context-1",
    "role": "ROLE_USER",
    "parts": [{ "text": "Find recent UiPath news" }]
  }
}
```

Show that JSON-RPC selects the operation with `method` at `POST /a2a/jsonrpc`, while HTTP+JSON selects it with `POST /a2a/rest/message:send`. Below the requests, compare the responses:

- JSON-RPC: `{ "jsonrpc": "2.0", "id": "request-1", "result": { "task": { ... } } }`.
- HTTP+JSON: `{ "task": { ... } }`.

Show a shared task core containing `id`, `contextId`, `status`, `history`, and `artifacts[].parts[].text`. Add a distinct error row: JSON-RPC protocol error object versus REST HTTP status plus error body.

- [ ] **Step 2: Create the accessible packet-anatomy SVG**

Mirror Step 1 using monospace packet text at a readable size. Use colored braces or background bands to separate transport envelope, operation selector, shared A2A message, and shared A2A response. Include the shared headers `Content-Type: application/json`, `A2A-Version: 1.0`, and optional `Authorization: Bearer <redacted>`.

- [ ] **Step 3: Create the task-events Excalidraw source**

The top half shows the concrete remote executor state machine:

```text
Task(SUBMITTED) -> TaskStatusUpdate(WORKING)
                -> Artifact(response text)
                -> TaskStatusUpdate(COMPLETED)
```

Add a failure branch from agent invocation to `TaskStatusUpdate(FAILED)` containing an agent message. Label the in-memory task store and event queue, and show that the initial `Task` must be enqueued before status or artifact events.

The bottom half compares delivery models:

- Current unary: `SendMessage` / `message:send`, one response after terminal state.
- Streaming send: `SendStreamingMessage` / `message:stream`, SSE event sequence.
- Subscription: `SubscribeToTask` / `tasks/{id}:subscribe`, attach to an existing task stream.
- Polling: `GetTask` / `GET tasks/{id}`, repeated snapshots until terminal state.

Use a solid outline around unary and dashed outlines around the three unimplemented client options.

- [ ] **Step 4: Create the accessible task-events SVG**

Mirror Step 3. Ensure the internal event queue is inside the orange remote-server boundary. Draw SSE events crossing the network only in the dashed comparison lane, never in the solid current-client lane.

- [ ] **Step 5: Validate the packet statements against installed SDK source**

Run:

```bash
rg -n "message:send|message:stream|tasks/\{id\}:subscribe|tasks/\{id\}" ../a2a-uipath-agent/.venv/lib/python3.13/site-packages/a2a/server/routes/rest_routes.py
rg -n "SendMessage|SendStreamingMessage|GetTask|SubscribeToTask" ../a2a-uipath-agent/.venv/lib/python3.13/site-packages/a2a/server/routes/jsonrpc_dispatcher.py
```

Expected: the REST paths and JSON-RPC method names used in the diagrams appear in the installed A2A SDK 1.1.0 source.

- [ ] **Step 6: Validate and inspect the protocol diagrams**

Run the Excalidraw JSON and SVG accessibility checks from Task 1 against the new files. Open both SVGs with the local image viewer and confirm that packet text is readable, shared models are visually obvious, and current versus optional delivery models cannot be confused.

- [ ] **Step 7: Commit the protocol diagrams**

```bash
git add docs/walkthrough/04-packet-anatomy.excalidraw docs/walkthrough/04-packet-anatomy.svg docs/walkthrough/05-task-events.excalidraw docs/walkthrough/05-task-events.svg
git commit -m "docs: diagram A2A packets and task delivery"
```

### Task 4: Diagram the unplanned client-agent handoff concept

**Files:**
- Create: `docs/walkthrough/07-future-handoff.excalidraw`
- Create: `docs/walkthrough/07-future-handoff.svg`

**Interfaces:**
- Consumes: The approved future-work boundaries and existing Agent Card/task concepts.
- Produces: One clearly non-normative architecture concept for the walkthrough's future-work section.

- [ ] **Step 1: Create the future-handoff Excalidraw source**

Place the entire architecture inside a gray dashed frame titled `Concept only — not specified or planned`. Show:

1. User sends a request to a client chat agent.
2. Client chat agent reads a registry of discovered Agent Cards.
3. A routing decision selects Remote Agent A or Remote Agent B based on skills and capabilities.
4. The client agent creates and tracks A2A task/context identifiers.
5. Remote results return as messages or artifacts.
6. The client agent synthesizes a transparent response that names delegated work.

Place the likely chat-agent runtime behind the Next.js server boundary, with a note that this is a preliminary security direction rather than an approved choice. Add visible question cards for model/framework, trust policy, wait model, concurrent tasks, approvals/cancellation, credential scope, partial failure, and user-visible delegation.

- [ ] **Step 2: Create the accessible future-handoff SVG**

Mirror Step 1 and include:

```xml
<title id="title">Conceptual client chat agent delegating work over A2A</title>
<desc id="desc">An unplanned server-side client chat agent discovers remote agents from their Agent Cards, delegates work over A2A, tracks remote tasks, and synthesizes results for the user.</desc>
```

Use gray dashed boundaries and a persistent `Future work` label to prevent readers from interpreting the diagram as current functionality.

- [ ] **Step 3: Validate and inspect the future-work diagram**

Run the Excalidraw JSON and SVG accessibility checks from Task 1 against both files. Open the SVG with the local image viewer. Confirm that the conceptual status and unresolved questions remain visible at normal document width.

- [ ] **Step 4: Commit the future-work diagram**

```bash
git add docs/walkthrough/07-future-handoff.excalidraw docs/walkthrough/07-future-handoff.svg
git commit -m "docs: diagram future A2A client-agent handoff"
```

### Task 5: Write the first-principles walkthrough

**Files:**
- Create: `WALKTHROUGH.md`

**Interfaces:**
- Consumes: All seven SVGs, current client source, sibling server source, and verified SDK binding behavior.
- Produces: The complete reader-facing walkthrough.

- [ ] **Step 1: Write the opening system overview and glossary**

Start with the audience promise and a prominent current-behavior summary:

> The current client sends one unary JSON-RPC `SendMessage` request and waits for one final response. It does not poll or consume an event stream. The remote server uses an event queue internally to build the final A2A task returned to the client.

Embed `docs/walkthrough/01-system-context.svg`. Define Agent Card, binding, JSON-RPC, HTTP+JSON, Message, Part, Task, task state, Artifact, task ID, context ID, SSE, polling, and subscription in plain language before using those terms deeply.

- [ ] **Step 2: Explain connection setup, discovery, and security boundaries**

Embed `02-connection-discovery.svg` and `06-state-security.svg`. Walk through `/api/connections`, token sealing, safe connection metadata, public `/.well-known/agent-card.json`, raw-card preservation, normalized-card fields, interface selection, same-origin enforcement, and discovery failure behavior.

Include short excerpts from:

- `saveConnectionAndDiscover()` in `src/hooks/useA2AClient.ts`.
- `POST()` in `src/app/api/connections/route.ts`.
- `saveConnectionToken()` and `readConnectionToken()` in `src/lib/server/token-cookies.ts`.
- `POST()` in `src/app/api/agent-card/route.ts`.
- `normalizeAgentCard()` and `selectJsonRpcUrl()` in `src/lib/a2a/protocol.ts`.

Follow each excerpt with `What it carries`, `What it deliberately omits`, and `Why it matters` explanations.

- [ ] **Step 3: Explain one complete current chat**

Embed `03-chat-sequence.svg`. Follow the numbered diagram one step at a time from `ChatPane.submit()` to the browser's final state update. Include representative application packets for browser-to-Next.js and Next.js-to-browser, making clear that these are application-local shapes rather than A2A protocol packets.

Include concise excerpts from:

- `ChatPane.submit()`.
- `useA2AClient.sendMessage()`.
- `sendChatMessage()`.
- `/api/chat` token resolution, discovery, headers, timeout, and response mapping.

Explain the two simultaneous identifiers: the local browser `sessionId` and the remote A2A `contextId`.

- [ ] **Step 4: Explain both bindings and packet differences**

Embed `04-packet-anatomy.svg`. Show complete JSON-RPC and HTTP+JSON send request examples, their endpoints, their response envelopes, and an explicit comparison table covering operation selection, request envelope, response envelope, errors, streaming, task lookup, subscription, and cancellation.

State that the current client implements only JSON-RPC `SendMessage`, while the concrete server advertises both `JSONRPC` and `HTTP+JSON` interfaces. Explain that both bindings share the same logical A2A message and task models.

Include the exact `buildSendMessageRequest()` excerpt and explain request ID versus message ID versus context ID.

- [ ] **Step 5: Explain remote receipt, task creation, event waiting, and response assembly**

Embed `05-task-events.svg`. Use `build_app()` to explain route registration and `DefaultRequestHandler`. Use `UiPathAgentExecutor.execute()` to explain the required initial task, `TaskUpdater.start_work()`, agent invocation, artifact emission, completion, and failure.

Explain that the remote SDK's unary handler consumes the event sequence and produces the final `SendMessageResponse`; the current Next.js `fetch` waits for that response for up to 60 seconds. Contrast this with streaming send, task subscription, and polling without implying those paths exist in the client.

- [ ] **Step 6: Explain response parsing, persistence, later turns, and failures**

Show a representative final JSON-RPC response containing `result.task`, terminal status, history, and a text artifact. Walk through `extractAssistantText()` in its actual precedence order: artifacts, status message, history, direct message parts, then invalid-response error.

Explain how `a2aTaskId` and `a2aContextId` are mapped onto `ChatMessage`, how the pending assistant placeholder is replaced, how safe state is sanitized into `localStorage`, and how the latest context ID is reused on later turns.

Add a failure table with these layers and concrete client codes:

- Input/URL validation: `INVALID_REQUEST`.
- Discovery: `DISCOVERY_FAILED` or `TIMEOUT`.
- Credential: `MISSING_TOKEN` or `UNAUTHORIZED`.
- Remote HTTP transport: `NETWORK`.
- JSON-RPC error or unusable packet: `INVALID_RESPONSE`.
- Remote A2A task failure: failed task status/message returned inside a successful transport response.

Clarify where the current normalizer can surface remote failure text and where it cannot infer success from HTTP status alone.

- [ ] **Step 7: Write the future-work and code-map sections**

Embed `07-future-handoff.svg`. Describe the client chat agent only as a possible future orchestrator that discovers agents, selects one, delegates, tracks task/context IDs, and synthesizes results. Repeat that no framework, runtime, routing policy, waiting model, or security design has been approved.

End with:

- A file-to-responsibility code map for all load-bearing client files and `../a2a-uipath-agent/server.py`.
- A compact packet/endpoint cheat sheet.
- A `What is implemented today` versus `What the protocol/server can support` versus `What is future work` table.

- [ ] **Step 8: Verify walkthrough links and content**

Run:

```bash
rg -n '^!\[.*\]\(docs/walkthrough/[0-9]{2}-.*\.svg\)$' WALKTHROUGH.md
```

Expected: exactly seven embedded walkthrough SVG lines.

Run:

```bash
rg -n 'SendMessage|message:send|SendStreamingMessage|message:stream|GetTask|tasks/\{id\}|SubscribeToTask|subscribe' WALKTHROUGH.md
```

Expected: all current and comparison operations are documented.

Run:

```bash
rg -n 'does not poll|does not.*SSE|one.*request.*open|Future work|not.*specified|not.*planned' WALKTHROUGH.md
```

Expected: current wait behavior and future-work boundaries are explicit.

Run:

```bash
rg -n 'tidy-log|Bearer [A-Za-z0-9_-]{16,}|client_secret|UIPATH_CLIENT_SECRET=' WALKTHROUGH.md docs/walkthrough || true
```

Expected: no secret values, private deployed hostname, or populated client secret.

- [ ] **Step 9: Commit the walkthrough**

```bash
git add WALKTHROUGH.md
git commit -m "docs: add A2A client lifecycle walkthrough"
```

### Task 6: Link and comprehensively verify the documentation

**Files:**
- Modify: `README.md`
- Verify: `WALKTHROUGH.md`
- Verify: `docs/walkthrough/*.excalidraw`
- Verify: `docs/walkthrough/*.svg`

**Interfaces:**
- Consumes: Complete walkthrough and all diagram pairs.
- Produces: Discoverable, verified documentation ready for handoff.

- [ ] **Step 1: Add a concise README link**

After the opening description, add:

```markdown
See [WALKTHROUGH.md](WALKTHROUGH.md) for a visual, code-level explanation of
Agent Card discovery, A2A message transports, task events, and the complete chat
lifecycle.
```

Do not duplicate walkthrough content in the README.

- [ ] **Step 2: Validate all Excalidraw sources and SVG accessibility**

Run:

```bash
node -e 'const fs=require("fs"); const dir="docs/walkthrough"; const files=fs.readdirSync(dir); const ex=files.filter(f=>f.endsWith(".excalidraw")); const svg=files.filter(f=>f.endsWith(".svg")); if(ex.length!==7||svg.length!==7) throw new Error(`expected 7 pairs, got ${ex.length}/${svg.length}`); for(const f of ex){const d=JSON.parse(fs.readFileSync(`${dir}/${f}`,"utf8")); if(d.type!=="excalidraw"||d.version!==2||!Array.isArray(d.elements)||d.elements.length===0) throw new Error(f);} console.log("validated",ex.length,"Excalidraw sources and",svg.length,"SVG images");'
```

Expected: `validated 7 Excalidraw sources and 7 SVG images`.

Run:

```bash
rg -L 'role="img" aria-labelledby="title desc"' docs/walkthrough/*.svg
rg -L '<title id="title">' docs/walkthrough/*.svg
rg -L '<desc id="desc">' docs/walkthrough/*.svg
```

Expected: no output.

- [ ] **Step 3: Verify local links and source references**

Run:

```bash
node -e 'const fs=require("fs"),path=require("path"); const missing=[]; for(const file of ["WALKTHROUGH.md","README.md"]){const text=fs.readFileSync(file,"utf8"); for(const match of text.matchAll(/\]\(([^)]+)\)/g)){const raw=match[1].replace(/^<|>$/g,"").split("#")[0]; if(!raw||/^(https?:|mailto:)/.test(raw)) continue; const target=path.resolve(path.dirname(file),raw); if(!fs.existsSync(target)) missing.push(`${file}: ${raw}`);}} if(missing.length){console.error(missing.join("\n"));process.exit(1);} console.log("all local Markdown targets exist");'
```

Expected: `all local Markdown targets exist`. This includes the sibling `../a2a-uipath-agent/server.py` target.

Also verify all named functions remain present:

```bash
rg -n 'function submit|async function sendMessage|sendChatMessage|buildSendMessageRequest|extractAssistantText|saveConnectionToken|readConnectionToken' src
rg -n 'class UiPathAgentExecutor|async def execute|def build_agent_card|def build_app' ../a2a-uipath-agent/server.py
```

Expected: every referenced function or class appears.

- [ ] **Step 4: Perform final visual QA**

Open all seven SVG files with the local image viewer. Check each at full view and normal document width for clipped labels, overlaps, broken arrows, unreadable packet text, inconsistent colors, and ambiguous current-versus-future styling. Correct both the `.excalidraw` source and matching `.svg` whenever a visual change is needed.

- [ ] **Step 5: Run repository checks**

Run:

```bash
git diff --check
git status --short
```

Expected: no whitespace errors; status contains only the intended README change before the final commit.

Because this plan does not modify JavaScript or TypeScript, `npm test` is not required. If implementation changes any `.js`, `.jsx`, `.ts`, or `.tsx` file, run `npm test` and require a passing result before completion.

- [ ] **Step 6: Commit discoverability and final corrections**

```bash
git add README.md WALKTHROUGH.md docs/walkthrough
git commit -m "docs: finalize A2A lifecycle guide"
```

- [ ] **Step 7: Confirm a clean handoff**

Run:

```bash
git status --short
git log -7 --oneline
```

Expected: clean working tree and a visible sequence of scoped documentation commits for diagrams, walkthrough, and final verification.
