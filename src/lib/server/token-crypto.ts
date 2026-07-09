const VERSION = "v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64UrlEncode(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function base64UrlDecode(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, "base64url"));
}

async function getWebCrypto(): Promise<Crypto> {
  if (globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }

  const { webcrypto } = await import("node:crypto");
  return webcrypto as unknown as Crypto;
}

async function getSubtleCrypto(): Promise<Crypto["subtle"]> {
  return (await getWebCrypto()).subtle;
}

async function importAesKey(secret: string): Promise<CryptoKey> {
  const keyBytes = encoder.encode(secret);
  if (keyBytes.byteLength < 32) {
    throw new Error("A2A_COOKIE_SECRET must be at least 32 bytes");
  }

  const subtle = await getSubtleCrypto();
  const digest = await subtle.digest("SHA-256", keyBytes);
  return subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealToken(token: string, secret: string): Promise<string> {
  const cryptoImpl = await getWebCrypto();
  const subtle = cryptoImpl.subtle;
  const key = await importAesKey(secret);
  const iv = new Uint8Array(12);
  cryptoImpl.getRandomValues(iv);
  const cipherBuffer = await subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(token));
  const cipherText = new Uint8Array(cipherBuffer);

  return `${VERSION}.${base64UrlEncode(iv)}.${base64UrlEncode(cipherText)}`;
}

export async function unsealToken(sealed: string, secret: string): Promise<string> {
  const [version, ivValue, cipherValue] = sealed.split(".");
  if (version !== VERSION || !ivValue || !cipherValue) {
    throw new Error("Invalid token cookie format");
  }

  try {
    const subtle = await getSubtleCrypto();
    const key = await importAesKey(secret);
    const iv = base64UrlDecode(ivValue) as BufferSource;
    const cipherText = base64UrlDecode(cipherValue) as BufferSource;
    const plainBuffer = await subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      cipherText,
    );
    return decoder.decode(plainBuffer);
  } catch {
    throw new Error("Could not decrypt token cookie");
  }
}
