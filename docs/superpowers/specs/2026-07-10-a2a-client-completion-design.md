# A2A Client Completion Design

## Goal

Complete the existing `a2a-client` v1 so that browser sessions preserve A2A
conversation correlation, Vercel environment defaults are reflected accurately
in the UI, failures are actionable, connection status is explicit, and the app
can be deployed and smoke-tested on Vercel.

This is a completion pass over the existing app. It does not replace the
approved v1 architecture in the original Vercel design.

## Current Baseline

The current app already provides:

- A Next.js App Router UI and server proxy.
- Encrypted HTTP-only bearer-token cookies.
- Public agent-card discovery.
- JSON-RPC `SendMessage` requests.
- Browser-local connections, sessions, and message history.
- Private-network URL blocking and same-origin discovered endpoint validation.
- Unit and component tests, lint, and a successful production build.

The original implementation plan under the workspace-level `docs/` directory
is historical. Its unchecked boxes do not describe the current implementation
state. This completion design and its paired plan are the active source of work.

## Approaches Considered

### 1. Incremental protocol-to-release completion

Add each missing behavior behind focused types and tests, then deploy only after
the local verification gate passes. This keeps every task independently
reviewable and minimizes regressions in the existing security boundary.

This is the selected approach.

### 2. Deploy the current build, then fix gaps in production

This would produce a Vercel URL sooner, but it would establish a release while
known conversation, configuration, and error-state gaps remain. It also makes
deployment diagnosis harder because code defects and environment mistakes are
mixed together.

### 3. Replace the client state and API layer in one refactor

A larger refactor could unify operation state and protocol state, but it is not
needed for this demo-grade v1. The existing reducer, route handlers, and client
API wrappers are small enough to extend safely.

## Architecture Decisions

### A2A conversation correlation

`ChatRequestInput` will accept an optional `contextId`. The client will select
the latest assistant `a2aContextId` in the active local session and send it with
the next message. `buildSendMessageRequest` will place it on the A2A `message`
object as `contextId`.

The first message in a session omits `contextId`. A new local session therefore
starts a new A2A context. The client will not reuse a task ID because each new
message may create a new task inside the existing context.

This preserves protocol correlation. It does not claim that every remote agent
uses prior task history when generating its answer.

### Runtime default connection

Add `GET /api/config`, returning only safe default connection metadata:

- `id`
- `name`
- `baseUrl`
- `authMode`
- `hasToken`
- timestamps and initial discovery fields

The endpoint may inspect whether `A2A_DEFAULT_AGENT_BEARER_TOKEN` is configured,
but it must never return the token value. The client will fetch this config
before hydrating local state. The server-defined default connection wins for
the reserved default connection ID, while user-created connections and local
sessions remain intact.

If config loading fails, the client falls back to the compiled demo default and
surfaces a non-blocking configuration error.

### Structured errors and recovery

The client API wrapper will throw `ApiClientError` with `code`, `message`, and
HTTP `status`. Route handlers will map timeout exceptions to a stable `TIMEOUT`
code and HTTP 504.

Connection save failures remain inside the modal and do not close it. Discovery
refresh and delete failures appear in the page error banner. Missing-token and
unauthorized chat failures offer an Edit connection action. Failed chat sends
offer Retry without duplicating the original user message.

### Discovery state

`ConnectionMetadata` will add backward-compatible optional fields that are
populated by all new and migrated records:

- `discoveryStatus?: "not_checked" | "available" | "failed"`
- `lastCheckedAt?: string`

Successful and failed discovery attempts update both fields. Local-storage
sanitization will migrate existing records by defaulting absent status to
`available` when an agent card exists and `not_checked` otherwise.

The connection modal will provide a Test connection action. For v1, this tests
public agent-card discovery only; it does not validate a bearer token. The UI
will say this explicitly.

### Build and release boundary

Set `turbopack.root` to the app directory to remove the local multiple-lockfile
warning. Keep Vercel configuration in environment variables; do not add a
database or commit secrets.

Deployment is the final task. Before linking a Vercel project, uploading code,
or setting secrets, execution must confirm Vercel authentication and obtain the
user's approval for the external changes. Secret values must be entered through
Vercel's protected prompt or dashboard and must not be printed in logs.

## Component Boundaries

- `src/lib/a2a/protocol.ts`: A2A request and response shapes only.
- `src/app/api/chat/route.ts`: token resolution, discovery, timeout mapping, and
  A2A proxying.
- `src/app/api/config/route.ts`: safe runtime configuration projection.
- `src/lib/client/api.ts`: typed browser API errors and fetch wrappers.
- `src/lib/local-store.ts`: migration and persistence of safe browser state.
- `src/hooks/useA2AClient.ts`: operation orchestration, context selection,
  retry, and user-visible page errors.
- UI components: render actions and status; they do not interpret raw HTTP
  responses.

## Testing Strategy

Each behavior will be implemented test-first:

- Protocol tests verify optional `contextId` placement.
- Chat route tests verify forwarded context and timeout mapping.
- Config route tests prove that safe metadata is returned and token values are
  never serialized.
- Local-store tests cover migration and server-default merging.
- Hook tests cover save, refresh, delete, send, and retry failure paths.
- Component tests cover inline modal errors, test discovery, retry, edit-token
  actions, discovery status, and last-checked display.
- Final verification runs `npm test`, `npm run lint`, and `npm run build`.
- Release verification exercises the production URL, public discovery through
  the proxy, token save, a first message, and a follow-up message in one session.

## Acceptance Criteria

- A follow-up message in a local session forwards the latest A2A `contextId`.
- A new local session omits prior context.
- Vercel default name, URL, and token-presence state appear accurately in the
  browser without exposing the token.
- Connection save, refresh, delete, timeout, missing-token, unauthorized, and
  unsupported-protocol failures produce clear UI feedback.
- Failed chat sends can be retried without duplicating the user message.
- Missing or rejected tokens provide an Edit connection action.
- Connection discovery status and last checked time are visible.
- Test connection performs public agent-card discovery without persisting the
  connection or token.
- Tests, lint, and production build pass.
- The app is linked and deployed to Vercel only after explicit approval, with
  required environment variables configured and an authenticated chat smoke
  test completed.

## Out of Scope

- Streaming responses.
- Push notifications.
- Multi-user accounts.
- Database persistence.
- A UiPath Coded App variant.
- Remote-agent memory implementation.
- General production hardening beyond the existing v1 security boundary.
