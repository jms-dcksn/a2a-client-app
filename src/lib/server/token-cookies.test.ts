import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookieStore: {
    get: vi.fn(),
    set: vi.fn(),
  },
  cookies: vi.fn(),
  requireCookieSecret: vi.fn(),
  sealToken: vi.fn(),
  unsealToken: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

vi.mock("./env", () => ({
  requireCookieSecret: mocks.requireCookieSecret,
}));

vi.mock("./token-crypto", () => ({
  sealToken: mocks.sealToken,
  unsealToken: mocks.unsealToken,
}));

import {
  clearConnectionToken,
  getConnectionTokenCookieName,
  readConnectionToken,
  saveConnectionToken,
} from "./token-cookies";

describe("token-cookies", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cookies.mockResolvedValue(mocks.cookieStore);
    mocks.requireCookieSecret.mockReturnValue("12345678901234567890123456789012");
    mocks.sealToken.mockResolvedValue("sealed-token");
  });

  it("creates distinct cookie names for arbitrary connection ids", () => {
    const slashName = getConnectionTokenCookieName("a/b");
    const underscoreName = getConnectionTokenCookieName("a_b");

    expect(slashName).not.toBe(underscoreName);
    expect(slashName).toMatch(/^a2a_token_[A-Za-z0-9_-]+$/);
    expect(underscoreName).toMatch(/^a2a_token_[A-Za-z0-9_-]+$/);
  });

  it("saves cookies with the security attributes the browser expects", async () => {
    await saveConnectionToken("connection-1", "token-value", "https://agent.example.com");

    expect(mocks.sealToken).toHaveBeenCalledWith(
      JSON.stringify({
        token: "token-value",
        baseUrl: "https://agent.example.com",
      }),
      "12345678901234567890123456789012",
    );
    expect(mocks.cookieStore.set).toHaveBeenCalledWith(
      getConnectionTokenCookieName("connection-1"),
      "sealed-token",
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
        secure: false,
      },
    );
  });

  it("clears cookies with maxAge zero", async () => {
    await clearConnectionToken("connection-1");

    expect(mocks.cookieStore.set).toHaveBeenCalledWith(
      getConnectionTokenCookieName("connection-1"),
      "",
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 0,
        secure: false,
      },
    );
  });

  it("reads and unseals a saved token from the cookie store", async () => {
    mocks.cookieStore.get.mockReturnValue({ value: "sealed-value" });
    mocks.unsealToken.mockResolvedValue(
      JSON.stringify({
        token: "plain-token",
        baseUrl: "https://agent.example.com",
      }),
    );

    await expect(
      readConnectionToken("connection-1", "https://agent.example.com"),
    ).resolves.toBe("plain-token");
    expect(mocks.cookieStore.get).toHaveBeenCalledWith(
      getConnectionTokenCookieName("connection-1"),
    );
    expect(mocks.unsealToken).toHaveBeenCalledWith(
      "sealed-value",
      "12345678901234567890123456789012",
    );
  });

  it("returns undefined when the saved token is bound to a different base URL", async () => {
    mocks.cookieStore.get.mockReturnValue({ value: "sealed-value" });
    mocks.unsealToken.mockResolvedValue(
      JSON.stringify({
        token: "plain-token",
        baseUrl: "https://agent.example.com",
      }),
    );

    await expect(
      readConnectionToken("connection-1", "https://other.example.com"),
    ).resolves.toBeUndefined();
  });
});
