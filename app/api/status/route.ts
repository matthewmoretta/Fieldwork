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
    hasServerGemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasServerOpenAI: Boolean(process.env.OPENAI_COMPAT_API_KEY?.trim()),
    serverProvider: process.env.AI_PROVIDER?.trim() || null,
    // Names only: which services have a key in the environment. Never the keys.
    serverSearch: [["Tavily", "TAVILY_API_KEY"], ["Exa", "EXA_API_KEY"], ["Brave", "BRAVE_SEARCH_API_KEY"]].filter(([, k]) => process.env[k!]?.trim()).map(([n]) => n),
    serverDatabases: [["Apollo", "APOLLO_API_KEY"], ["Prospeo", "PROSPEO_API_KEY"], ["Hunter", "HUNTER_API_KEY"], ["Lusha", "LUSHA_API_KEY"]].filter(([, k]) => process.env[k!]?.trim()).map(([n]) => n),
    serverModel: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
  });
}
