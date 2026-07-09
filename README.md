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

## Required Environment

- `A2A_COOKIE_SECRET`: at least 32 bytes, used to encrypt bearer-token cookies.
- `A2A_DEFAULT_AGENT_NAME`: optional display name for the default agent.
- `A2A_DEFAULT_AGENT_URL`: optional default agent base URL.
- `A2A_DEFAULT_AGENT_BEARER_TOKEN`: optional server-side token for the default
  agent.

Bearer tokens entered in the UI are stored in encrypted HTTP-only cookies and
are never returned to browser-readable state.

## Verify

```bash
npm test
npm run lint
npm run build
```
