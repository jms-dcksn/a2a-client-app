# UiPath A2A v0.3 Compatibility Design

## Goal

Allow both direct chat and optional front-end agent mode to communicate with
UiPath-hosted A2A agents that publish a v0.3 Agent Card and accept v0.3
JSON-RPC, without changing the existing A2A v1.0 behavior.

The verified UiPath contract uses a top-level `url`,
`protocolVersion: "0.3.0"`, an empty `additionalInterfaces` array, and a null
`preferredTransport`. Its endpoint accepts `message/send` and returns a direct
JSON-RPC `result` containing a `kind: "message"` object.

## Confirmed Runtime Contract

The live probe established these requirements:

- Send the request to the Agent Card's top-level `url`.
- Use JSON-RPC method `message/send` for unary requests.
- Use message role `user`.
- Include `kind: "message"` on the message and `kind: "text"` on text parts.
- Include `configuration.acceptedOutputModes`, with `text/plain` for the
  current text chat.
- Use `configuration.blocking: true` for unary direct responses.
- Accept a direct result shaped as `kind: "message"`, with text parts,
  `taskId`, and `contextId`.
- Continue sending the configured bearer token to the advertised endpoint.

The successful probe omitted `A2A-Version`, so v0.3 requests will omit that
header. Existing v1.0 requests continue sending `A2A-Version: 1.0`.

## Approaches Considered

### Versioned JSON-RPC adapter — recommended

Normalize discovery into a JSON-RPC endpoint containing its URL and protocol
version, then let shared request builders and response parsers branch on that
version. Both direct chat and agent mode consume the same adapter.

This keeps version differences in the protocol layer, prevents route-level
conditionals from diverging, and leaves room for HTTP+JSON later without
pretending this UiPath card advertises it.

### UiPath-specific route fallback

Detect `staging.uipath.com` or `/agenthub_/a2a/` and hard-code v0.3 behavior in
the API routes. This is smaller initially but couples protocol semantics to one
vendor hostname and duplicates behavior between direct chat and agent mode.

### Adopt an official A2A SDK

Replace the local protocol helpers with an SDK that supports v0.3
compatibility. This provides broader coverage but adds a larger dependency and
would require reshaping the existing security, streaming, event, and error
boundaries. It is unnecessary for this focused compatibility change.

## Discovery and Selection

`AgentCardSummary` gains the normalized protocol version associated with the
selected JSON-RPC endpoint. Discovery supports both card generations:

- A2A v1.0: read `supportedInterfaces` entries using `protocolBinding`, `url`,
  and `protocolVersion`.
- A2A v0.3: read the top-level `url` and `preferredTransport`, plus legacy
  `additionalInterfaces` entries using `transport` and `url`.

For the verified UiPath card only, a v0.3 top-level URL with null or missing
`preferredTransport` is treated as JSON-RPC when no alternative interface is
declared. This is a compatibility rule for an otherwise ambiguous card, not a
general assumption that every top-level A2A URL is JSON-RPC.

The selected URL must continue to pass the existing same-origin restriction.
No bearer token or other secret is added to normalized or browser-persisted
card data.

## Request Construction

The protocol layer exposes version-aware unary and streaming request builders.

For v1.0, existing behavior remains unchanged:

- `SendMessage` and `SendStreamingMessage`.
- `ROLE_USER`.
- Text parts shaped as `{ "text": "..." }`.
- `A2A-Version: 1.0`.

For v0.3:

- `message/send` and `message/stream`.
- `user`.
- Message and part `kind` discriminators.
- `acceptedOutputModes: ["text/plain"]`.
- `blocking: true` for unary requests and no blocking flag for streaming.
- No `A2A-Version` header, matching the successful UiPath probe.

Existing context IDs are included in the version-appropriate message so
multi-turn sessions continue using the remote context returned by UiPath.

## Response and Streaming Handling

The existing unary parser already accepts a direct JSON-RPC result containing
message parts and IDs. Tests will lock in the exact successful UiPath response
shape.

Streaming parsing will additionally recognize v0.3 direct result objects by
their `kind` discriminator:

- `task` for task snapshots.
- `status-update` for status events.
- `artifact-update` for artifact events.
- `message` for a completed direct message.

The existing v1.0 wrapped forms remain supported. Unknown events and JSON-RPC
errors continue to fail explicitly rather than being silently discarded.

## Component Boundaries

- `src/lib/a2a/protocol.ts` owns card-version normalization, endpoint
  selection, versioned request construction, and common unary response parsing.
- `src/app/api/chat/route.ts` discovers the normalized endpoint and sends the
  version-appropriate unary request and headers.
- `src/lib/server/a2a-remote.ts` carries the normalized endpoint through agent
  discovery and uses it for unary or streaming delegation.
- `src/lib/types.ts` and `src/lib/agent/types.ts` carry only the non-secret
  normalized protocol metadata needed by those server paths.

## Error Handling

- A card with neither a usable v1.0 JSON-RPC interface nor a compatible v0.3
  JSON-RPC endpoint retains `UNSUPPORTED_PROTOCOL`.
- An explicitly HTTP+JSON-only card is not mislabeled as JSON-RPC.
- Cross-origin advertised endpoints retain the current discovery failure.
- JSON-RPC errors from UiPath continue surfacing their remote message.
- Authentication, timeout, and network error mappings remain unchanged.

## Testing and Verification

Test-driven implementation will add focused failures for:

- Normalizing the exact UiPath v0.3 Agent Card.
- Selecting its top-level URL and normalized `0.3` protocol version.
- Preserving v1.0 `supportedInterfaces` behavior.
- Refusing an explicitly HTTP+JSON-only legacy card.
- Building the verified v0.3 unary request.
- Extracting text, task ID, and context ID from the successful UiPath response.
- Direct chat sending the v0.3 payload without the v1.0 header.
- Agent-mode discovery and request construction using the same adapter.
- Parsing representative v0.3 streaming event envelopes while retaining v1.0
  coverage.

After each TypeScript change, run the focused test file and then `npm test` as
required by the repository instructions. Final verification is `npm test`,
`npm run lint`, `npm run build`, and `git diff --check`.

Live verification remains manual because the bearer token is not placed in the
repository or test fixtures. The verified unary curl response is the acceptance
reference for the direct-chat path.
