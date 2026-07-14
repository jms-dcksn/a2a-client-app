import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerConfig: vi.fn(),
  readConnectionToken: vi.fn(),
}));

vi.mock("@/lib/server/env", () => ({
  getServerConfig: mocks.getServerConfig,
}));

vi.mock("@/lib/server/token-cookies", () => ({
  readConnectionToken: mocks.readConnectionToken,
}));

import { resolveConnectionBearerToken } from "./connection-auth";

describe("resolveConnectionBearerToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerConfig.mockReturnValue({
      defaultAgent: {
        id: "default-agent",
        baseUrl: "https://default.example.com",
      },
    });
  });

  it("prefers a bearer token submitted with an unsaved connection", async () => {
    await expect(
      resolveConnectionBearerToken(
        {
          name: "New Agent",
          baseUrl: "https://agent.example.com",
          authMode: "bearer",
          bearerToken: "  typed-token  ",
          sendBearerTokenOnDiscovery: true,
        },
        "https://agent.example.com",
      ),
    ).resolves.toBe("typed-token");
    expect(mocks.readConnectionToken).not.toHaveBeenCalled();
  });

  it("uses the matching default environment token", async () => {
    mocks.getServerConfig.mockReturnValue({
      defaultAgent: {
        id: "default-agent",
        baseUrl: "https://default.example.com/",
        bearerToken: "default-token",
      },
    });

    await expect(
      resolveConnectionBearerToken(
        {
          id: "default-agent",
          name: "Default Agent",
          baseUrl: "https://default.example.com",
          authMode: "bearer",
          sendBearerTokenOnDiscovery: true,
        },
        "https://default.example.com",
      ),
    ).resolves.toBe("default-token");
  });

  it("falls back to the encrypted connection cookie", async () => {
    mocks.readConnectionToken.mockResolvedValue("saved-token");

    await expect(
      resolveConnectionBearerToken(
        {
          id: "conn-1",
          name: "Saved Agent",
          baseUrl: "https://agent.example.com",
          authMode: "bearer",
          sendBearerTokenOnDiscovery: true,
        },
        "https://agent.example.com",
      ),
    ).resolves.toBe("saved-token");
    expect(mocks.readConnectionToken).toHaveBeenCalledWith(
      "conn-1",
      "https://agent.example.com",
    );
  });
});
