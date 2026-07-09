# A2A Client

Minimal Next.js client for configuring A2A agent connections and chatting through
a server-side proxy.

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

Set `A2A_COOKIE_SECRET` in the Vercel project environment before deploying.
Add the optional `A2A_DEFAULT_AGENT_NAME`, `A2A_DEFAULT_AGENT_URL`, and
`A2A_DEFAULT_AGENT_BEARER_TOKEN` variables only if you want Vercel to preseed a
default agent connection.

## Verify

```bash
npm test
npm run lint
npm run build
```
