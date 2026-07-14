import { describe, expect, it } from "vitest";
import { appendRawA2AEvent, sanitizeRawA2AEvents } from "./raw-events";

describe("raw A2A event history", () => {
  it("keeps response events in receipt order", () => {
    const first = appendRawA2AEvent([], { result: { status: "working" } });
    const second = appendRawA2AEvent(first, { result: { status: "completed" } });

    expect(second).toEqual([
      { result: { status: "working" } },
      { result: { status: "completed" } },
    ]);
  });

  it("bounds history and removes credential-shaped fields", () => {
    const events = Array.from({ length: 55 }, (_, index) => ({
      index,
      authorization: "Bearer hidden",
      nested: { apiKey: "hidden", value: "visible" },
    }));

    const result = sanitizeRawA2AEvents(events);

    expect(result).toHaveLength(50);
    expect(result[0]).toMatchObject({
      index: 0,
      nested: { value: "visible" },
    });
    expect(JSON.stringify(result)).not.toContain("hidden");
  });
});
