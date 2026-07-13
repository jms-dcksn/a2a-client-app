# Agent Card Modal Design

## Goal

Let users inspect a connection's A2A agent card from the sidebar without leaving the current chat. The modal presents a readable summary and the actual raw discovery document, and it provides a recovery path when discovery has not succeeded.

## Entry Point

Each connection in the sidebar receives a `View agent card` icon action beside the existing Settings and Delete actions. Opening the modal does not select the connection, change the active session, or trigger discovery automatically.

The action remains available for every connection, including connections whose card has not been checked or whose most recent discovery failed.

## Modal Content

The modal is associated with the connection whose action was clicked. When a discovered card is available, it shows:

- Agent name and description.
- Provider and version when supplied.
- Advertised JSON-RPC and HTTP+JSON interfaces when supplied.
- Skills with their names, identifiers, and descriptions.
- Discovery status and the last-checked timestamp.
- A collapsed `Raw JSON` section containing the actual discovery response formatted as JSON.

The modal provides Close and Refresh actions. Refresh is disabled while discovery is running and updates both the readable summary and raw JSON when successful.

When no card is available, the modal shows the connection name, base URL, discovery status, and a `Fetch agent card` action. Discovery failures appear inline and leave the modal open so the user can retry or close it.

## Data Flow

The agent-card API returns both the normalized `AgentCardSummary` and the raw JSON document from the same discovery request. A successful discovery action stores both values on the connection with the same `lastCheckedAt` timestamp.

`ConnectionMetadata` gains an optional raw-card field. The local-state sanitizer accepts a raw card only when it is a JSON object. Because the field is optional, existing saved connections remain valid and display their normalized summary; their raw section explains that the raw snapshot becomes available after Refresh.

The existing header refresh control and the new modal refresh control use the same discovery operation. The operation returns the discovered result on success and throws after updating failure state, allowing the modal to show an inline error while existing fire-and-forget callers explicitly consume the rejection.

## Component Boundaries

- `Sidebar` emits an `onViewAgentCard(connection)` callback from the new per-connection action.
- `A2AClientPage` owns the connection selected for the agent-card modal and controls open/close behavior.
- A new `AgentCardModal` renders summary, empty, loading, failure, and raw-JSON states.
- The API client, reducer, and local-state layer carry the raw discovery document without changing chat behavior.

## Accessibility

The modal uses dialog semantics with an accessible title, a labelled close button, and keyboard focus placed inside the dialog when opened. Sidebar and modal icon controls have explicit accessible names. The raw JSON disclosure uses a native `details` element.

## Verification

Tests cover:

- Opening the correct connection's modal from the sidebar without changing selection.
- Rendering normalized metadata, skills, interfaces, and formatted raw JSON.
- The undiscovered empty state and `Fetch agent card` action.
- Refresh loading, success, and inline failure behavior.
- API preservation of the raw discovery document.
- Reducer and local-storage handling of the optional raw card.
- Backward compatibility with stored connections that contain only a normalized summary.

Run the focused tests during test-driven implementation, followed by `npm test`, `npm run lint`, and `npm run build`.
