export const REMOTE_RESPONSE_TEXT_LIMIT = 20_000;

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
