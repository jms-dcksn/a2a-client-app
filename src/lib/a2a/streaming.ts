import { A2AClientError } from "./protocol";

type PayloadHandler = (payload: unknown) => void | Promise<void>;

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return;
  }

  throw signal.reason instanceof Error
    ? signal.reason
    : new DOMException("The operation was aborted", "AbortError");
}

async function emitEvent(
  lines: string[],
  onPayload: PayloadHandler,
): Promise<"continue" | "done"> {
  const data = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""))
    .join("\n");

  if (!data) {
    return "continue";
  }
  if (data === "[DONE]") {
    return "done";
  }

  let payload: unknown;
  try {
    payload = JSON.parse(data);
  } catch {
    throw new A2AClientError(
      "A2A stream returned invalid JSON",
      "INVALID_RESPONSE",
      502,
    );
  }

  await onPayload(payload);
  return "continue";
}

export async function parseSseStream(
  stream: ReadableStream<Uint8Array>,
  onPayload: PayloadHandler,
  signal?: AbortSignal,
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let eventLines: string[] = [];

  try {
    while (true) {
      throwIfAborted(signal);
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });

      const lines = buffer.split(/\r?\n/);
      buffer = done ? "" : lines.pop() || "";

      for (const line of lines) {
        throwIfAborted(signal);
        if (line === "") {
          if ((await emitEvent(eventLines, onPayload)) === "done") {
            return;
          }
          eventLines = [];
          continue;
        }
        if (!line.startsWith(":")) {
          eventLines.push(line);
        }
      }

      if (done) {
        if (buffer) {
          eventLines.push(buffer);
        }
        await emitEvent(eventLines, onPayload);
        return;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
