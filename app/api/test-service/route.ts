import { z } from "zod";
import { errorResponse, gate, okResponse, readJson, resolveCompaniesHouseKey } from "@/lib/server/guard";
import { resolveDbKeys, testService, type TestableService } from "@/lib/server/b2bFetch";
import { resolveSearchKeys } from "@/lib/server/search";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const Body = z.object({ service: z.enum(["Apollo", "Prospeo", "Hunter", "Lusha", "Tavily", "Exa", "Brave", "CompaniesHouse"]) });

/** The individual "Test" buttons in Settings → Search and B2B databases. */
export async function POST(req: Request) {
  const g = gate(req, "test-service", { limit: 20 });
  if (!g.ok) return g.response;
  let body: unknown;
  try {
    body = await readJson(req, 2_000);
  } catch {
    return errorResponse("bad_request", "The request body wasn't valid JSON.");
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) return errorResponse("bad_request", "Unknown service.");
  const service = parsed.data.service as TestableService;
  const keys: Record<string, string | undefined> = { ...resolveDbKeys(req), ...resolveSearchKeys(req), CompaniesHouse: resolveCompaniesHouseKey(req) || undefined };
  const key = keys[service];
  if (!key) return errorResponse("no_api_key", "No key for this service: paste one in Settings, or set it in Vercel and redeploy.");
  const r = await testService(service, key);
  return okResponse({ passed: r.ok, message: r.message });
}
