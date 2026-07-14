import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  clearConnectionToken: vi.fn(),
  readConnectionToken: vi.fn(),
  saveConnectionToken: vi.fn(),
}));

vi.mock("@/lib/server/token-cookies", () => ({
  clearConnectionToken: mocks.clearConnectionToken,
  readConnectionToken: mocks.readConnectionToken,
  saveConnectionToken: mocks.saveConnectionToken,
}));

describe("POST /api/connections", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("A2A_COOKIE_SECRET", "12345678901234567890123456789012");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("stores a submitted bearer token and returns safe metadata", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/connections", {
        method: "POST",
        body: JSON.stringify({
          name: "Agent One",
          baseUrl: "https://agent.example.com",
          authMode: "bearer",
          bearerToken: "secret-token",
          sendBearerTokenOnDiscovery: true,
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.connection.name).toBe("Agent One");
    expect(body.connection.hasToken).toBe(true);
    expect(body.connection.sendBearerTokenOnDiscovery).toBe(true);
    expect(JSON.stringify(body)).not.toContain("secret-token");
    expect(mocks.saveConnectionToken).toHaveBeenCalledOnce();
    expect(mocks.saveConnectionToken).toHaveBeenCalledWith(
      body.connection.id,
      "secret-token",
      "https://agent.example.com",
    );
    expect(mocks.clearConnectionToken).not.toHaveBeenCalled();
  });

  it("preserves hasToken when a bearer connection is edited without replacing the saved token", async () => {
    mocks.readConnectionToken.mockResolvedValue("saved-token");

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/connections", {
        method: "POST",
        body: JSON.stringify({
          id: "conn-1",
          name: "Renamed Agent",
          baseUrl: "https://agent.example.com/",
          authMode: "bearer",
        }),
      }),
    );

    await expect(response.json()).resolves.toEqual({
      connection: expect.objectContaining({
        id: "conn-1",
        name: "Renamed Agent",
        baseUrl: "https://agent.example.com",
        authMode: "bearer",
        hasToken: true,
      }),
    });
    expect(mocks.readConnectionToken).toHaveBeenCalledWith(
      "conn-1",
      "https://agent.example.com",
    );
    expect(mocks.saveConnectionToken).not.toHaveBeenCalled();
    expect(mocks.clearConnectionToken).not.toHaveBeenCalled();
  });

  it("clears a stale bearer token cookie when the edited base URL no longer matches", async () => {
    mocks.readConnectionToken.mockResolvedValue(undefined);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/connections", {
        method: "POST",
        body: JSON.stringify({
          id: "conn-1",
          name: "Moved Agent",
          baseUrl: "https://other.example.com",
          authMode: "bearer",
        }),
      }),
    );

    await expect(response.json()).resolves.toEqual({
      connection: expect.objectContaining({
        id: "conn-1",
        authMode: "bearer",
        hasToken: false,
        baseUrl: "https://other.example.com",
      }),
    });
    expect(mocks.readConnectionToken).toHaveBeenCalledWith(
      "conn-1",
      "https://other.example.com",
    );
    expect(mocks.clearConnectionToken).toHaveBeenCalledWith("conn-1");
    expect(mocks.saveConnectionToken).not.toHaveBeenCalled();
  });

  it("clears any saved cookie when auth mode is none", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/connections", {
        method: "POST",
        body: JSON.stringify({
          id: "conn-1",
          name: "Open Agent",
          baseUrl: "https://agent.example.com",
          authMode: "none",
        }),
      }),
    );

    await expect(response.json()).resolves.toEqual({
      connection: expect.objectContaining({
        id: "conn-1",
        authMode: "none",
        hasToken: false,
      }),
    });
    expect(mocks.readConnectionToken).not.toHaveBeenCalled();
    expect(mocks.saveConnectionToken).not.toHaveBeenCalled();
    expect(mocks.clearConnectionToken).toHaveBeenCalledWith("conn-1");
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
