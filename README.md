# A2A Client

Next.js client for direct A2A chat or an optional Vercel AI SDK front-end agent
that discovers and delegates to configured remote agents.

See [WALKTHROUGH.md](WALKTHROUGH.md) for a visual, code-level explanation of
Agent Card discovery, A2A message transports, task events, and the complete chat
lifecycle.

## Run Locally

```bash
cp .env.local.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

## Environment

- Required: `A2A_COOKIE_SECRET` with at least 32 bytes for encrypted bearer-token cookies.
- Local front-end agent: `AI_GATEWAY_API_KEY` from Vercel AI Gateway.
- Optional: `A2A_ORCHESTRATOR_MODEL`; defaults to `openai/gpt-5-mini`.
- Optional: `A2A_DEFAULT_AGENT_NAME`, `A2A_DEFAULT_AGENT_URL`, and
  `A2A_DEFAULT_AGENT_BEARER_TOKEN` for the preloaded default connection.

Bearer tokens entered in the UI are stored in encrypted HTTP-only cookies and
are never returned to browser-readable state.

Bearer connections authenticate A2A message calls. Agent Card discovery stays
public by default; enable **Send bearer token during Agent Card discovery** on
an individual connection when that agent protects its discovery endpoint.

## Create the AI Gateway API Key

The key authenticates the server-side front-end agent to Vercel AI Gateway. It
is not a provider key and must never be exposed with a `NEXT_PUBLIC_` prefix.

1. Open the [Vercel AI Gateway API Keys page](https://vercel.com/ai-gateway/api-keys)
   for the team that owns the project.
2. Select **Create Key**, name it for this app, and optionally set a spend quota.
3. Copy the generated value and add it to `.env.local` as
   `AI_GATEWAY_API_KEY`. The AI SDK reads it automatically.
4. Restart `npm run dev` after changing `.env.local`.

Vercel deployments automatically receive a short-lived `VERCEL_OIDC_TOKEN`, so
the deployed app normally does not need a stored `AI_GATEWAY_API_KEY`. See
[Vercel AI Gateway authentication](https://vercel.com/docs/ai-gateway/authentication-and-byok).

## Deploy to Vercel

1. Link the project with `vercel link`.
2. In **Project Settings > Environment Variables**, add `A2A_COOKIE_SECRET` for
   Production, Preview, and Development.
3. Optionally add `A2A_DEFAULT_AGENT_NAME`, `A2A_DEFAULT_AGENT_URL`, and
   `A2A_DEFAULT_AGENT_BEARER_TOKEN`, plus `A2A_ORCHESTRATOR_MODEL` to override
   the model.
4. Add `AI_GATEWAY_API_KEY` there only if OIDC is unavailable in the target
   runtime; keep it server-only.
5. Deploy with `vercel --prod`.

Never commit or print environment secret values. The runtime config endpoint
returns only safe connection metadata and token presence.

## Front-End Agent Behavior

Enable **Front-end agent** in the sidebar to make it the active chat. At the
start of every turn, the server refreshes each eligible Agent Card, discovers
its current skills, and creates request-scoped delegation tools. The agent may
delegate sequentially to at most three remote agents and streams its own text.

If a card advertises A2A streaming, genuine remote task, status, artifact, and
completion events appear in the delegation timeline. If it does not, the UI
shows only locally known **Delegated** and **Waiting** states until the unary
`SendMessage` response arrives; it does not invent intermediate progress.

Limits are six model/tool steps, 120 seconds per remote request, and 240 seconds
for the complete turn. Agent chats and remote context IDs persist locally;
bearer tokens remain in encrypted HTTP-only cookies.

## Verify

```bash
npm test
npm run lint
npm run build
```
