import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerConfig: vi.fn(),
}));

vi.mock("@/lib/server/env", () => ({
  getServerConfig: mocks.getServerConfig,
}));

describe("GET /api/config", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerConfig.mockReturnValue({
      cookieSecret: "12345678901234567890123456789012",
      defaultAgent: {
        id: "default-uipath-web-search-agent",
        name: "Environment Agent",
        baseUrl: "https://environment.example.com",
        bearerToken: "never-return-this-token",
      },
    });
  });

  it("returns safe runtime default metadata without the bearer token", async () => {
    const { GET } = await import("./route");

    const response = await GET();
    const responseText = await response.clone().text();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      defaultConnection: {
        id: "default-uipath-web-search-agent",
        name: "Environment Agent",
        baseUrl: "https://environment.example.com",
        authMode: "bearer",
        hasToken: true,
        discoveryStatus: "not_checked",
      },
    });
    expect(responseText).not.toContain("never-return-this-token");
  });
});
