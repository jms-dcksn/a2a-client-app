import { describe, expect, it } from "vitest";
import {
  appendRemoteResponseChunk,
  appendRemoteResponseText,
} from "./response-text";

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

describe("appendRemoteResponseChunk", () => {
  it("does not let a later status message replace artifact output", () => {
    let response = appendRemoteResponseChunk(
      { text: "", source: undefined },
      "Draft response",
      "status",
    );
    response = appendRemoteResponseChunk(response, "Final answer", "artifact", false);
    response = appendRemoteResponseChunk(response, "Completed", "status");

    expect(response).toEqual({ text: "Final answer", source: "artifact" });
  });

  it("allows an artifact to replace streamed status text before appending chunks", () => {
    let response = appendRemoteResponseChunk(
      { text: "Working draft", source: "status" },
      "Final",
      "artifact",
      false,
    );
    response = appendRemoteResponseChunk(response, " answer", "artifact", true);

    expect(response).toEqual({ text: "Final answer", source: "artifact" });
  });
});
