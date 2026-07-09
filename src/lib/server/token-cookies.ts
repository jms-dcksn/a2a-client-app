import "server-only";

import { cookies } from "next/headers";
import { requireCookieSecret } from "./env";
import { sealToken, unsealToken } from "./token-crypto";

const ONE_WEEK_SECONDS = 60 * 60 * 24 * 7;

export function getConnectionTokenCookieName(connectionId: string): string {
  const encodedId = Buffer.from(connectionId, "utf8").toString("base64url");
  return `a2a_token_${encodedId}`;
}

export async function saveConnectionToken(connectionId: string, token: string): Promise<void> {
  const cookieStore = await cookies();
  const sealed = await sealToken(token, requireCookieSecret());
  cookieStore.set(getConnectionTokenCookieName(connectionId), sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ONE_WEEK_SECONDS,
  });
}

export async function readConnectionToken(connectionId: string): Promise<string | undefined> {
  const cookieStore = await cookies();
  const sealed = cookieStore.get(getConnectionTokenCookieName(connectionId))?.value;
  if (!sealed) {
    return undefined;
  }

  return unsealToken(sealed, requireCookieSecret());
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
