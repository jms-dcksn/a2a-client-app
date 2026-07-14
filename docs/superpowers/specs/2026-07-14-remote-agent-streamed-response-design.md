# Remote Agent Streamed Response Design

## Purpose

Move streamed response text from the delegation progress details into the
agent-mode conversation. Keep the protocol progress bar visible, but render the
remote agent's response as a separate, named Markdown card before any response
the front-end agent adds.

## Approved Behavior

- The delegation progress bar remains visible and continues to show normalized
  A2A lifecycle phases.
- A remote response appears immediately below its progress bar in a bounded
  card labeled with the remote Agent Card name.
- Streaming UiPath A2A v0.3 response text updates that card in place as chunks
  arrive.
- The remote response supports Markdown, including headings, emphasis, lists,
  links, tables, block quotes, inline code, and fenced code blocks.
- Raw HTML in remote Markdown is not rendered.
- Any front-end-agent response is rendered in its own bounded card below the
  remote response and labeled `Front-end agent`.
- Remote and front-end content never share one visual response card.
- Unary remote responses use the same named Markdown card after the response
  arrives.
- Multiple sequential delegations retain their own progress and response cards
  in stream order.

## Message and Data Model

Add a typed `data-remote-response` UI message part with:

- `delegationId`: stable ID shared with the related progress event;
- `connectionId`: configured connection ID;
- `agentName`: display name from the freshly discovered Agent Card;
- `text`: cumulative response text;
- `state`: `streaming`, `complete`, or `failed`.

The existing `data-delegation` part remains responsible for lifecycle state,
task and context identifiers, repair actions, and raw protocol events. It no
longer renders response text inside `Technical details`.

The remote-agent tool writes `data-delegation` and `data-remote-response` using
stable IDs. Repeated writes reconcile the existing parts instead of producing
one card per token. The front-end agent's normal AI SDK text parts remain
separate and are rendered as its own response card.

## Stream Text Assembly

The A2A transport exposes response text independently from progress detail.
Artifact updates use the protocol's append semantics when supplied. For status
messages or servers that omit an explicit append flag, assembly accepts both
cumulative snapshots and deltas:

- identical text is ignored;
- a new value that begins with the retained value replaces it as a newer
  cumulative snapshot;
- otherwise the new value is appended as the next delta without inventing
  whitespace.

The resulting cumulative text is bounded before it is sent to or persisted by
the browser. The tool result still returns the complete remote text to the
front-end agent so it can decide whether additional synthesis is useful.

## Rendering

Agent-mode assistant turns render parts as a vertical sequence rather than one
shared outer assistant bubble:

1. delegation progress card;
2. related named remote-response card;
3. front-end-agent text card, when present.

The remote-response card uses a Markdown renderer with GitHub-flavored Markdown
support. It applies repo-owned styles for readable prose, tables, links, and
scrollable code blocks. React owns all rendered elements; raw HTML is disabled
so remote output cannot inject executable markup.

Incomplete Markdown is re-rendered from the cumulative string on each
throttled UI update. Temporary formatting changes while a delimiter is
unfinished are acceptable; the card must remain readable and preserve all
visible text throughout the stream.

## Persistence and Compatibility

The local-state sanitizer accepts only valid, bounded
`data-remote-response` parts. It truncates IDs, names, and text using the
existing agent-message limits. Credential-shaped object fields are not added to
this part.

Older saved sessions without remote-response parts continue to load. Existing
delegation parts that contain `remoteText` remain accepted for backward
compatibility, but new rendering does not show that legacy field in technical
details.

## Error and Edge-Case Behavior

- A failure after partial output keeps the partial remote-response card visible
  and marks it failed while the progress card shows the terminal failure.
- A failure before any response text does not render an empty remote card.
- Repeated or cumulative snapshots do not duplicate text.
- Empty response chunks do not create or update a card.
- Unary responses create one complete remote-response update.
- Front-end-agent errors continue to use the existing retry surface and are not
  attributed to the remote agent.
- Links use safe renderer defaults and do not enable raw HTML.

## Accessibility

- Each remote response is an `article` labeled as a response from its named
  agent.
- The front-end response is independently labeled `Front-end agent`.
- Ownership is communicated in text and does not depend on color.
- Wide tables and code blocks scroll within the response card without widening
  the chat layout.
- Existing progress-bar labels and values remain unchanged.

## Testing and Verification

Implementation follows test-first development and covers:

- delta, cumulative, repeated, and empty chunk assembly;
- UiPath v0.3 status-message and artifact-update response extraction;
- stable cumulative `data-remote-response` writes during streaming;
- unary, completed, partial-failure, and multiple-delegation behavior;
- local persistence sanitization and backward compatibility;
- named remote and front-end response cards in correct order;
- incremental Markdown rendering for lists, links, tables, and code;
- raw HTML remaining inert;
- no empty remote response card;
- existing delegation progress, raw-event, retry, and cancellation behavior.

Run `npm test` after each JavaScript or TypeScript change. Final verification is
the full `npm test` suite, `npm run lint`, and `npm run build`.

## Out of Scope

- Changing remote-agent selection or routing.
- Suppressing the front-end agent at the model or prompt layer.
- Rendering remote tool calls or reasoning traces as chat responses.
- Adding server-side conversation persistence.
- Changing direct-chat rendering.
