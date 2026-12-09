import { DEFAULT_MODEL, guard, okResponse } from "@/lib/server/guard";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Checks the passcode, and tells the UI whether a server-side key exists (never the key itself). */
export async function POST(req: Request) {
  const blocked = guard(req, "status", 30);
  if (blocked) return blocked;
  return okResponse({
    hasServerKey: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    hasServerCompaniesHouseKey: Boolean(process.env.COMPANIES_HOUSE_API_KEY?.trim()),
    serverModel: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
  });
}
