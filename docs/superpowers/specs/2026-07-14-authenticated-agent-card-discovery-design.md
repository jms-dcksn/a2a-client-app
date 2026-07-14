# Authenticated Agent Card Discovery Design

## Goal

Allow each A2A connection to opt into sending its bearer token when fetching `/.well-known/agent-card.json`. Existing and new connections default to unauthenticated discovery.

## Connection model

Add `sendBearerTokenOnDiscovery: boolean` to connection input and stored connection metadata. The value defaults to `false` when absent so existing browser state remains compatible.

The default UiPath connection also starts with the value set to `false`. Saving or testing a connection carries the checkbox value through the existing connection input contract.

## Modal behavior

Add an unchecked checkbox beneath the bearer-token field labeled “Send bearer token during Agent Card discovery.” When editing a connection, initialize it from the saved connection value. Reopening or switching connections resets it from current props, matching the existing form-reset behavior.

The connection-test explanation reflects whether discovery is public or bearer-authenticated. The checkbox does not reveal or copy the saved token into browser-readable state.

## Server behavior

All Agent Card discovery paths use the connection setting:

- Connection testing through `/api/agent-card`
- Direct-chat endpoint discovery through `/api/chat`
- Front-end-agent discovery through `discoverRemoteAgent`

When the setting is enabled, the server resolves the bearer token from the existing encrypted HTTP-only cookie or the default agent environment configuration and adds `Authorization: Bearer <token>` to the Agent Card request. When disabled, discovery remains unauthenticated.

If authenticated discovery is enabled but no token is available, the request fails with the existing `MISSING_TOKEN` response rather than silently making an unauthenticated request.

The token is sent only to the normalized connection base URL's fixed `/.well-known/agent-card.json` path. Existing same-origin validation remains in force for any message endpoint advertised by the returned card.

## Compatibility and persistence

Older saved connections that omit the new field load it as `false`. Sanitized local storage may contain only the boolean setting; bearer-token values remain excluded. Connection API responses continue to expose only safe metadata.

## Testing

Use test-driven development to cover:

- The modal defaults the checkbox off and submits its selected value.
- Editing and switching connections restore the saved checkbox state.
- Connection metadata persists and sanitizes the boolean, defaulting missing values to `false`.
- Connection testing sends the Authorization header only when enabled.
- Direct-chat discovery sends the Authorization header only when enabled.
- Front-end-agent discovery sends the Authorization header only when enabled.
- Every authenticated-discovery path returns `MISSING_TOKEN` when enabled without an available token.
- Existing public discovery and authenticated message behavior remain unchanged.

## Verification

Run `npm test`, `npm run lint`, and `npm run build` after implementation.
