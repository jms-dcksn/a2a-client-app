export const REMOTE_RESPONSE_TEXT_LIMIT = 20_000;

export type RemoteResponseSource = "status" | "artifact" | "message";

export interface RemoteResponseAccumulator {
  text: string;
  source?: RemoteResponseSource;
}

export function appendRemoteResponseText(
  current: string,
  next: string,
  append?: boolean,
): string {
  if (!next || next === current) {
    return current.slice(0, REMOTE_RESPONSE_TEXT_LIMIT);
  }

  const combined = append === false
    ? next
    : append === true
      ? `${current}${next}`
      : next.startsWith(current)
        ? next
        : `${current}${next}`;
  return combined.slice(0, REMOTE_RESPONSE_TEXT_LIMIT);
}

export function appendRemoteResponseChunk(
  current: RemoteResponseAccumulator,
  next: string,
  source?: RemoteResponseSource,
  append?: boolean,
): RemoteResponseAccumulator {
  if (!next) {
    return current;
  }
  if (
    source === "status" &&
    (current.source === "artifact" || current.source === "message")
  ) {
    return current;
  }

  const sourceChanged = Boolean(source && current.source && source !== current.source);
  return {
    text: appendRemoteResponseText(
      sourceChanged ? "" : current.text,
      next,
      append,
    ),
    source: source || current.source,
  };
}
