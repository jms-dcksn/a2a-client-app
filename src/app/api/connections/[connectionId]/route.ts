import { NextResponse } from "next/server";
import { clearConnectionToken } from "@/lib/server/token-cookies";

interface RouteContext {
  params: Promise<{ connectionId: string }>;
}

export async function DELETE(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { connectionId } = await context.params;
  await clearConnectionToken(connectionId);
  return new NextResponse(null, { status: 204 });
}
