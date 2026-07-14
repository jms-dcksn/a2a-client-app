import { NextResponse } from "next/server";
import { getServerConfig } from "@/lib/server/env";
import { safeConnection } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const config = getServerConfig();
  const defaultConnection = safeConnection({
    id: config.defaultAgent.id,
    name: config.defaultAgent.name,
    baseUrl: config.defaultAgent.baseUrl,
    authMode: "bearer",
    hasToken: Boolean(config.defaultAgent.bearerToken),
    sendBearerTokenOnDiscovery: false,
  });

  return NextResponse.json({ defaultConnection });
}
