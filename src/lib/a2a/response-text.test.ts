import { describe, expect, it } from "vitest";
import { appendRemoteResponseText } from "./response-text";

describe("appendRemoteResponseText", () => {
  it("accepts cumulative snapshots without duplicating retained text", () => {
    expect(appendRemoteResponseText("Hello", "Hello world")).toBe("Hello world");
    expect(appendRemoteResponseText("Hello", "Hello")).toBe("Hello");
  });

  it("appends delta chunks without inventing whitespace", () => {
    expect(appendRemoteResponseText("Hello", " world")).toBe("Hello world");
    expect(appendRemoteResponseText("Hello", " world", true)).toBe("Hello world");
  });

  it("replaces text when the protocol explicitly disables append", () => {
    expect(appendRemoteResponseText("Hello", "Replacement", false)).toBe("Replacement");
  });

  it("ignores empty chunks", () => {
    expect(appendRemoteResponseText("Hello", "")).toBe("Hello");
  });
});
