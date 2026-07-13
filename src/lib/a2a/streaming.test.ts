import { describe, expect, it, vi } from "vitest";
import { parseSseStream } from "./streaming";

function streamFrom(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe("parseSseStream", () => {
  it("parses an event split across transport chunks", async () => {
    const onPayload = vi.fn();

    await parseSseStream(
      streamFrom(
        'data: {"result":{"task":{"id":',
        '"task-1"}}}\n\n',
      ),
      onPayload,
    );

    expect(onPayload).toHaveBeenCalledWith({
      result: { task: { id: "task-1" } },
    });
  });

  it("joins multiple data lines and ignores comments", async () => {
    const onPayload = vi.fn();

    await parseSseStream(
      streamFrom(
        ": keepalive\n",
        'data: {"result":\n',
        'data: {"message":{"parts":[{"text":"hello"}]}}}\n\n',
      ),
      onPayload,
    );

    expect(onPayload).toHaveBeenCalledWith({
      result: { message: { parts: [{ text: "hello" }] } },
    });
  });

  it("stops at the done sentinel", async () => {
    const onPayload = vi.fn();

    await parseSseStream(
      streamFrom(
        'data: {"result":{"id":"task-1"}}\n\n',
        "data: [DONE]\n\n",
        'data: {"result":{"id":"task-2"}}\n\n',
      ),
      onPayload,
    );

    expect(onPayload).toHaveBeenCalledTimes(1);
  });

  it("throws a typed error for malformed JSON", async () => {
    await expect(
      parseSseStream(streamFrom("data: not-json\n\n"), vi.fn()),
    ).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
      message: "A2A stream returned invalid JSON",
    });
  });

  it("propagates cancellation", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("Stopped", "AbortError"));

    await expect(
      parseSseStream(
        streamFrom('data: {"result":{"id":"task-1"}}\n\n'),
        vi.fn(),
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
