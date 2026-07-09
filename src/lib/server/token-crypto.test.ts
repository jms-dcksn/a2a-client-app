import { describe, expect, it } from "vitest";
import { sealToken, unsealToken } from "./token-crypto";

const SECRET = "12345678901234567890123456789012";

describe("token-crypto", () => {
  it("round-trips a bearer token without exposing plaintext", async () => {
    const sealed = await sealToken("secret-token", SECRET);

    expect(sealed).toMatch(/^v1\./);
    expect(sealed).not.toContain("secret-token");
    await expect(unsealToken(sealed, SECRET)).resolves.toBe("secret-token");
  });

  it("rejects short cookie secrets", async () => {
    await expect(sealToken("secret-token", "short")).rejects.toThrow(
      "A2A_COOKIE_SECRET must be at least 32 bytes",
    );
  });

  it("rejects tampered payloads", async () => {
    const sealed = await sealToken("secret-token", SECRET);
    const tampered = `${sealed.slice(0, -2)}aa`;

    await expect(unsealToken(tampered, SECRET)).rejects.toThrow(
      "Could not decrypt token cookie",
    );
  });
});
