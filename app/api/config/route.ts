import { NextResponse } from "next/server";
import { clientIp, errorResponse, passcodeConfig, rateLimit } from "@/lib/server/guard";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Public, unauthenticated: says only whether the server is running on the
 * fallback passcode in production, so the UI can show a warning banner.
 * It never returns the passcode itself.
 */
export async function GET(req: Request) {
  if (!rateLimit(`config:${clientIp(req)}`, 60, 60_000).allowed) return errorResponse("rate_limited", "Slow down a moment.");
  const { usingFallback } = passcodeConfig();
  return NextResponse.json(
    { insecureDefaultInProduction: usingFallback && process.env.NODE_ENV === "production" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
