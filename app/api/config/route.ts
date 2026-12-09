import { NextResponse } from "next/server";
import { clientIp, errorResponse, passcodeConfig, rateLimit } from "@/lib/server/guard";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Public, unauthenticated: says only whether APP_PASSCODE is missing, so the
 * UI can explain why it's locked (production) or open (development).
 * It never returns the passcode itself.
 */
export async function GET(req: Request) {
  if (!rateLimit(`config:${clientIp(req)}`, 60, 60_000).allowed) return errorResponse("rate_limited", "Slow down a moment.");
  const { lockedInProd, openInDev } = passcodeConfig();
  return NextResponse.json(
    { passcodeMissingInProduction: lockedInProd, passcodeOffInDevelopment: openInDev },
    { headers: { "Cache-Control": "no-store" } },
  );
}
