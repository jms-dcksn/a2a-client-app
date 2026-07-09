import "server-only";

import { cookies } from "next/headers";
import { requireCookieSecret } from "./env";
import { sealToken, unsealToken } from "./token-crypto";

const ONE_WEEK_SECONDS = 60 * 60 * 24 * 7;

interface TokenCookiePayload {
  token: string;
  baseUrl: string;
}

export function getConnectionTokenCookieName(connectionId: string): string {
  const encodedId = Buffer.from(connectionId, "utf8").toString("base64url");
  return `a2a_token_${encodedId}`;
}

export async function saveConnectionToken(
  connectionId: string,
  token: string,
  baseUrl: string,
): Promise<void> {
  const cookieStore = await cookies();
  const payload: TokenCookiePayload = { token, baseUrl };
  const sealed = await sealToken(JSON.stringify(payload), requireCookieSecret());
  cookieStore.set(getConnectionTokenCookieName(connectionId), sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ONE_WEEK_SECONDS,
  });
}

export async function readConnectionToken(
  connectionId: string,
  expectedBaseUrl: string,
): Promise<string | undefined> {
  const cookieStore = await cookies();
  const sealed = cookieStore.get(getConnectionTokenCookieName(connectionId))?.value;
  if (!sealed) {
    return undefined;
  }

  const unsealed = await unsealToken(sealed, requireCookieSecret());

  let payload: TokenCookiePayload;
  try {
    payload = JSON.parse(unsealed) as TokenCookiePayload;
  } catch {
    return undefined;
  }

  if (payload.baseUrl !== expectedBaseUrl) {
    return undefined;
  }

  return payload.token;
}

export async function clearConnectionToken(connectionId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(getConnectionTokenCookieName(connectionId), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
