import { DEFAULT_MODEL, gate, okResponse } from "@/lib/server/guard";
import { deploymentEnv, envValue, flagsFor, providerFor } from "@/lib/server/env";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Checks the passcode, and tells the UI which services have server keys (booleans only, never the keys). */
export async function POST(req: Request) {
  const g = gate(req, "status", { limit: 30 }, { limit: 30, windowMs: 60_000 });
  if (!g.ok) return g.response;
  const env = flagsFor(g.access);
  return okResponse({
    hasServerKey: env.anthropic,
    serverModel: envValue("ANTHROPIC_MODEL") || DEFAULT_MODEL,
    hasServerCompaniesHouseKey: env.companiesHouse,
    hasServerGemini: env.gemini,
    hasServerOpenAI: env.openai,
    serverProvider: providerFor(g.access),
    serverSearch: ([["Tavily", env.tavily], ["Exa", env.exa], ["Brave", env.brave]] as const).filter(([, on]) => on).map(([n]) => n),
    serverDatabases: ([["Apollo", env.apollo], ["Prospeo", env.prospeo], ["Hunter", env.hunter], ["Lusha", env.lusha]] as const).filter(([, on]) => on).map(([n]) => n),
    env,
    deployment: deploymentEnv(),
    access: g.access,
  });
}
