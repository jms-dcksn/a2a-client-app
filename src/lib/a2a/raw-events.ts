const RAW_EVENT_LIMIT = 50;
const COLLECTION_LIMIT = 50;
const TEXT_LIMIT = 20_000;
const MAX_DEPTH = 5;
const SENSITIVE_KEY = /authorization|cookie|token|secret|api[_-]?key/i;

function sanitizeJsonValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) {
    return undefined;
  }
  if (typeof value === "string") {
    return value.slice(0, TEXT_LIMIT);
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, COLLECTION_LIMIT)
      .map((item) => sanitizeJsonValue(item, depth + 1))
      .filter((item) => item !== undefined);
  }
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value).slice(0, COLLECTION_LIMIT)) {
      if (SENSITIVE_KEY.test(key)) {
        continue;
      }
      const sanitized = sanitizeJsonValue(item, depth + 1);
      if (sanitized !== undefined) {
        result[key.slice(0, 100)] = sanitized;
      }
    }
    return result;
  }
  return undefined;
}

export function sanitizeRawA2AEvents(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .slice(0, RAW_EVENT_LIMIT)
    .map((event) => sanitizeJsonValue(event))
    .filter((event) => event !== undefined);
}

export function appendRawA2AEvent(
  history: unknown[],
  payload: unknown,
): unknown[] {
  return sanitizeRawA2AEvents([...history, payload]);
}
