# A2A Client

Minimal Next.js client for configuring A2A agent connections and chatting through
a server-side proxy.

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
- Optional: `A2A_DEFAULT_AGENT_NAME`, `A2A_DEFAULT_AGENT_URL`, and
  `A2A_DEFAULT_AGENT_BEARER_TOKEN` for the preloaded default connection.

Bearer tokens entered in the UI are stored in encrypted HTTP-only cookies and
are never returned to browser-readable state.

## Vercel

1. Link the project with `vercel link`.
2. Add `A2A_COOKIE_SECRET` for Production, Preview, and Development using the
   protected Vercel prompt or dashboard.
3. Optionally add `A2A_DEFAULT_AGENT_NAME`, `A2A_DEFAULT_AGENT_URL`, and
   `A2A_DEFAULT_AGENT_BEARER_TOKEN`.
4. Deploy with `vercel --prod`.

Never commit or print environment secret values. The runtime config endpoint
returns only safe connection metadata and token presence.

## Verify

```bash
npm test
npm run lint
npm run build
```
