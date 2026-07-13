import { afterEach, describe, expect, it, vi } from "vitest";
import { isTimeoutError, normalizeBaseUrl } from "./http";

describe("server/http", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows public HTTPS agent URLs in production", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(normalizeBaseUrl("https://agent.example.com/")).toBe(
      "https://agent.example.com",
    );
  });

  it("blocks localhost and obvious private IPv4 targets in production", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(() => normalizeBaseUrl("http://localhost:3000")).toThrow(
      "Base URL must not target a private network host",
    );
    expect(() => normalizeBaseUrl("http://127.0.0.1:3000")).toThrow(
      "Base URL must not target a private network host",
    );
    expect(() => normalizeBaseUrl("http://169.254.169.254/latest/meta-data")).toThrow(
      "Base URL must not target a private network host",
    );
  });

  it("keeps local and test usage permissive unless explicitly blocked", () => {
    vi.stubEnv("NODE_ENV", "test");

    expect(normalizeBaseUrl("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
  });

  it("supports explicit private-network blocking outside production", () => {
    vi.stubEnv("NODE_ENV", "test");

    expect(() =>
      normalizeBaseUrl("http://[fd00::1]:3000", { blockPrivateNetwork: true }),
    ).toThrow("Base URL must not target a private network host");
  });

  it("recognizes timeout errors without classifying other network errors", () => {
    expect(
      isTimeoutError(Object.assign(new Error("timed out"), { name: "TimeoutError" })),
    ).toBe(true);
    expect(isTimeoutError(new Error("network failed"))).toBe(false);
  });
});
