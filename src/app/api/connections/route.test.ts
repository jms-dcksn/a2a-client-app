import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cookieSet = vi.fn();
const COOKIE_SECRET = "12345678901234567890123456789012";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: cookieSet,
    get: vi.fn(),
  }),
}));

describe("POST /api/connections", () => {
  beforeEach(() => {
    cookieSet.mockClear();
    vi.stubEnv("A2A_COOKIE_SECRET", COOKIE_SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("stores token in a cookie and returns safe metadata", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/connections", {
        method: "POST",
        body: JSON.stringify({
          name: "Agent One",
          baseUrl: "https://agent.example.com",
          authMode: "bearer",
          bearerToken: "secret-token",
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.connection.name).toBe("Agent One");
    expect(body.connection.hasToken).toBe(true);
    expect(JSON.stringify(body)).not.toContain("secret-token");
    expect(cookieSet).toHaveBeenCalledOnce();
    expect(cookieSet.mock.calls[0]?.[1]).not.toContain("secret-token");
  });

  it("rejects non-http base URLs", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/connections", {
        method: "POST",
        body: JSON.stringify({
          name: "Bad Agent",
          baseUrl: "file:///tmp/agent",
          authMode: "none",
        }),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "INVALID_REQUEST",
        message: "Base URL must use http or https",
      },
    });
  });
});
