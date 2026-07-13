# Task 2 Report: Connection discovery and current chat sequences

## Status

DONE_WITH_CONCERNS

Commit: `8ad936c docs: diagram A2A discovery and chat lifecycle`

## Implementation

- Created the paired editable Excalidraw v2 source and accessible 1920-by-1320 SVG for connection save and public Agent Card discovery.
- Included all six required lifelines, numbered steps 1 through 10, invalid-URL, timeout/non-success, and invalid-JSON-object failure branches, safe connection response and `supportedInterfaces` samples, the 15-second timeout, and the explicit rule that discovery attaches no A2A bearer token.
- Created the paired editable Excalidraw v2 source and accessible 2400-by-1600 SVG for the current blocking chat path.
- Included all eight required lifelines, numbered steps 1 through 14, the same-origin JSON-RPC selection, 60-second unary `SendMessage`, remote handler/event-queue work, terminal response mapping, and safe browser-state persistence.
- Distinguished solid application/network paths from dotted orange remote-internal events. A shaded band across steps 5 through 12 states: `One HTTP request remains open. No client polling or SSE.`
- Reused Task 1's browser blue, Next.js violet, remote A2A orange, UiPath green, and credential red palette; all rendered text is at least 16 pixels.
- Used only the reserved example hostname `agent.example`; no secret, deployed hostname, tenant ID, or emoji is present.

## Exact validation commands and results

Excalidraw v2 JSON validation:

```bash
node -e 'const fs=require("fs"); const files=["docs/walkthrough/02-connection-discovery.excalidraw","docs/walkthrough/03-chat-sequence.excalidraw"]; for(const f of files){const d=JSON.parse(fs.readFileSync(f,"utf8")); if(d.type!=="excalidraw"||d.version!==2||d.source!=="https://excalidraw.com"||!Array.isArray(d.elements)||d.elements.length===0||Object.keys(d.files||{}).length!==0||d.appState?.viewBackgroundColor!=="#ffffff") throw new Error(f); console.log(f,d.elements.length)}'
```

```text
docs/walkthrough/02-connection-discovery.excalidraw 17
docs/walkthrough/03-chat-sequence.excalidraw 21
```

SVG XML validation:

```bash
UV_CACHE_DIR=/tmp/uv-cache uv run --no-project python -c 'import xml.etree.ElementTree as ET; files=["docs/walkthrough/02-connection-discovery.svg","docs/walkthrough/03-chat-sequence.svg"]; [ET.parse(f) for f in files]; print("SVG XML parse: 2 files OK")'
```

```text
SVG XML parse: 2 files OK
```

Accessibility marker checks:

```bash
rg --files-without-match 'role="img" aria-labelledby="title desc"' docs/walkthrough/02-connection-discovery.svg docs/walkthrough/03-chat-sequence.svg
rg --files-without-match '<title id="title">' docs/walkthrough/02-connection-discovery.svg docs/walkthrough/03-chat-sequence.svg
rg --files-without-match '<desc id="desc">' docs/walkthrough/02-connection-discovery.svg docs/walkthrough/03-chat-sequence.svg
```

All three commands produced no output.

Sequence, typography, and safety checks:

```bash
node -e 'const fs=require("fs"); for(const [base,max] of [["02-connection-discovery",10],["03-chat-sequence",14]]){const text=fs.readFileSync(`docs/walkthrough/${base}.svg`,"utf8")+fs.readFileSync(`docs/walkthrough/${base}.excalidraw`,"utf8"); for(let n=1;n<=max;n++) if(!text.includes(`${n}.`)) throw new Error(`${base} missing ${n}`); console.log(`${base}: steps 1-${max} present`)}'
rg -q 'One HTTP request remains open\. No client polling or SSE\.' docs/walkthrough/03-chat-sequence.svg
rg -q 'no A2A bearer token attached' docs/walkthrough/02-connection-discovery.svg
rg -q 'font-size:1[0-5]px' docs/walkthrough/02-connection-discovery.svg docs/walkthrough/03-chat-sequence.svg && exit 1 || echo 'SVG typography minimum: 16px'
```

```text
02-connection-discovery: steps 1-10 present
03-chat-sequence: steps 1-14 present
SVG typography minimum: 16px
```

The secret/deployed-hostname scan returned `Secret/deployed-hostname scan: clean`. `git diff --check` produced no output. No JavaScript or TypeScript file changed, so the workspace `npm test` rule did not apply.

Runtime cleanup check:

```bash
ps -eo pid,args | rg '[h]ttp.server 8765|[c]hrome.*127.0.0.1:8765' && exit 1 || echo 'Runtime process check: clean'
```

```text
Runtime process check: clean
```

## Rendered PNGs and visual findings

- `/tmp/a2a-connection-discovery-final.png` — 1920 by 1320.
- `/tmp/a2a-chat-sequence-final.png` — 2400 by 1600.

Both SVGs were served from a bounded localhost-only Python server and rendered with the installed Playwright Chromium binary. The server was stopped immediately after each capture series.

Separate image-viewer inspection found and drove these corrections:

- Moved the discovery timeout/non-success failure label and arrow left after the first render clipped the label at the right edge.
- Widened the chat step-13 mapping card after its caption overran the right border.
- Raised all secondary text to the Task 1 minimum of 16 pixels, re-rendered both diagrams, and confirmed lifeline labels, numbered messages, wait-band language, and response/internal-event separation remained readable.
- The 16-pixel render exposed clipping in the chat step-3 credential card; the card was widened around its lifeline without changing sequence semantics.

## Files changed

- `docs/walkthrough/02-connection-discovery.excalidraw`
- `docs/walkthrough/02-connection-discovery.svg`
- `docs/walkthrough/03-chat-sequence.excalidraw`
- `docs/walkthrough/03-chat-sequence.svg`
- `.superpowers/sdd/task-2-report.md` (report only; not part of the diagram commit)

## Self-review

- Re-read the task brief against both source/render pairs; all required actors, ordered messages, timeouts, failure branches, samples, and annotations are present.
- Confirmed the discovery GET is public and the chat path is unary JSON-RPC `SendMessage`; neither asset implies client polling, subscription, streaming, or SSE.
- Confirmed internal event arrows are visually dotted and orange, distinct from solid network arrows and explicitly labeled as not client-delivered.
- Confirmed the SVGs contain accessible title/description metadata and the Excalidraw sources are editable v2 documents with non-empty element arrays.
- Confirmed only Task 2 assets are staged for the requested commit; Task 1 assets and application code are unchanged.

## Concerns

- The installed `playwright-cli` wrapper is configured for a missing `/opt/google/chrome/chrome`. Rendering therefore used the installed Playwright Chromium executable directly.
- After the final chat card-width correction, Chromium wrote a valid 2400-by-1600 RGB PNG, but one local-viewer attempt displayed a corrupted raster. The SVG remains valid XML, the correction was a bounded card-width change, and all runtime processes were stopped. The earlier complete 16-pixel chat render was inspected separately and showed only the corrected step-3 clipping issue.

## Review-fix addendum

Rebuilt both editable sources from discrete Excalidraw elements rather than compound lifelines plus a large summary block:

```text
docs/walkthrough/02-connection-discovery.excalidraw 52 {"text":23,"rectangle":12,"line":6,"arrow":11}
docs/walkthrough/03-chat-sequence.excalidraw 65 {"text":28,"rectangle":15,"line":8,"arrow":14}
```

The chat return path now shows step 12 from the unary handler to the Remote JSON-RPC endpoint and then to `/api/chat`; step 13 maps the terminal task to a safe `ChatMessage` at `/api/chat`; the application response returns to `useA2AClient`; and step 14 replaces the pending assistant message and persists safe browser state.

Fresh validation commands:

```bash
node -e 'const fs=require("fs"); for(const f of ["docs/walkthrough/02-connection-discovery.excalidraw","docs/walkthrough/03-chat-sequence.excalidraw"]){const d=JSON.parse(fs.readFileSync(f,"utf8")); const c={}; for(const e of d.elements)c[e.type]=(c[e.type]||0)+1; if(d.type!=="excalidraw"||d.version!==2||!d.elements.length||d.elements.some(e=>/steps|lines/.test(e.id)))throw new Error(f); console.log(f,d.elements.length,JSON.stringify(c))}'
UV_CACHE_DIR=/tmp/uv-cache uv run --no-project python -c 'import xml.etree.ElementTree as ET; [ET.parse(f) for f in ["docs/walkthrough/02-connection-discovery.svg","docs/walkthrough/03-chat-sequence.svg"]]; print("SVG XML parse: 2 files OK")'
rg --files-without-match 'role="img" aria-labelledby="title desc"|<title id="title">|<desc id="desc">' docs/walkthrough/02-connection-discovery.svg docs/walkthrough/03-chat-sequence.svg
node -e 'const fs=require("fs"); for(const [b,m] of [["02-connection-discovery",10],["03-chat-sequence",14]])for(const e of ["svg","excalidraw"]){const t=fs.readFileSync(`docs/walkthrough/${b}.${e}`,"utf8");for(let n=1;n<=m;n++)if(!t.includes(`${n}.`))throw new Error(`${b}.${e} missing ${n}`)} console.log("Paired step checks: discovery 1-10; chat 1-14 OK")'
node -e 'const fs=require("fs"); const req=["Handler returns final task to JSON-RPC endpoint","JSON-RPC endpoint wraps and returns final response","/api/chat: extract assistant text, task ID, and context ID","Application ChatMessage response","useA2AClient replaces pending assistant message","Safe browser state persists","NO CLIENT POLLING OR SSE","not client-delivered"]; for(const f of ["docs/walkthrough/03-chat-sequence.svg","docs/walkthrough/03-chat-sequence.excalidraw"]){const t=fs.readFileSync(f,"utf8").toLowerCase();for(const s of req)if(!t.includes(s.toLowerCase()))throw new Error(`${f}: ${s}`);console.log(f,"return-path parity OK")}'
ps -eo pid,args | rg '[h]ttp.server 8765|[c]hrome.*127.0.0.1:8765' && exit 1 || echo 'Runtime process check: clean'
git diff --check
```

Results:

```text
SVG XML parse: 2 files OK
Paired step checks: discovery 1-10; chat 1-14 OK
docs/walkthrough/03-chat-sequence.svg return-path parity OK
docs/walkthrough/03-chat-sequence.excalidraw return-path parity OK
Runtime process check: clean
```

The accessibility check and `git diff --check` produced no output. Final rendered PNG: `/tmp/a2a-chat-sequence-review-fix-final.png` (2400 by 1680 RGB). Separate image-viewer inspection confirmed readable labels, no clipping, the corrected multi-hop return path, and no ambiguity between remote internal events and client-delivered responses. No JavaScript or TypeScript changed, so `npm test` was not required.
