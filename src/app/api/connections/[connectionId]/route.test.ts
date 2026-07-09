import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  clearConnectionToken: vi.fn(),
}));

vi.mock("@/lib/server/token-cookies", () => ({
  clearConnectionToken: mocks.clearConnectionToken,
}));

describe("DELETE /api/connections/[connectionId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("clears the saved token cookie for the connection", async () => {
    const { DELETE } = await import("./route");

    const response = await DELETE(new Request("http://localhost/api/connections/conn-1"), {
      params: Promise.resolve({ connectionId: "conn-1" }),
    });

    expect(response.status).toBe(204);
    expect(mocks.clearConnectionToken).toHaveBeenCalledWith("conn-1");
  });
});
