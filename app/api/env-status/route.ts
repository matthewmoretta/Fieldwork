import { guard, okResponse } from "@/lib/server/guard";
import { deploymentEnv, envFlags, envProvider } from "@/lib/server/env";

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
  const blocked = guard(req, "env-status", 30);
  if (blocked) return blocked;
  return okResponse({ env: envFlags(), provider: envProvider(), deployment: deploymentEnv() });
}
