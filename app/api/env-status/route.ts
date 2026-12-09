import { gate, okResponse } from "@/lib/server/guard";
import { deploymentEnv, flagsFor, providerFor } from "@/lib/server/env";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * Which services have a server-side key in process.env. Booleans only: never
 * a key, a prefix or a length. Behind the passcode like every other route.
 * Settings calls this each time it opens, so new Vercel variables show up
 * after a redeploy without logging out.
 */
export async function POST(req: Request) {
  const g = gate(req, "env-status", { limit: 30 }, { limit: 30, windowMs: 60_000 });
  if (!g.ok) return g.response;
  return okResponse({ env: flagsFor(g.access), provider: providerFor(g.access), deployment: deploymentEnv(), access: g.access });
}
