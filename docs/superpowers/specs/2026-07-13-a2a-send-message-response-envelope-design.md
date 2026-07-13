# A2A SendMessage Response Envelope Compatibility

## Problem

The A2A client reads task fields directly from the JSON-RPC `result`. A2A SDK 1.1.0 instead returns `SendMessageResponse`, which wraps a task under `result.task` or a direct response message under `result.message`. Valid assistant text is therefore missed and reported as `INVALID_RESPONSE`.

## Design

Update `extractAssistantText` to select its payload in this order:

1. `result.task` when it is present.
2. `result.message` when it is present.
3. `result` itself for compatibility with existing direct-task responses.

After selecting the payload, retain the current extraction precedence: the last text-bearing artifact, then the task status message, then the latest history message. A direct response message is handled by reading its own parts before reporting that no assistant text exists.

The change remains confined to the protocol parser. The API route, browser state, and agent implementation do not change.

## Error Handling

JSON-RPC errors continue to take precedence. Responses with no text in any supported shape continue to raise `A2AClientError` with code `INVALID_RESPONSE`.

## Verification

Add regression tests covering an SDK-wrapped task artifact and an SDK-wrapped direct message. Preserve the existing direct-task tests, then run the focused protocol tests and the complete `npm test` suite.
