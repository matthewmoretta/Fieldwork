import { z } from "zod";
import { errorResponse, gate, okResponse, readJson, resolveCompaniesHouseKey } from "@/lib/server/guard";
import { CompaniesHouseError, lookupCorporateFootprint, makeChGet } from "@/lib/server/companiesHouse";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  company: z.string().trim().min(2, "Enter a company name.").max(160),
  person: z.string().trim().max(120).default(""),
});

/** Stand-alone Companies House lookup: used by the dossier card to check (or re-check) a company. */
export async function POST(req: Request) {
  const g = gate(req, "companies-house", { limit: 20 }, { limit: 10, windowMs: 600_000 });
  if (!g.ok) return g.response;
  const key = resolveCompaniesHouseKey(req);
  if (!key) return errorResponse("no_api_key", "No Companies House key. Add a free one in Settings (it takes about a minute).");
  let body: unknown;
  try {
    body = await readJson(req, 5_000);
  } catch {
    return errorResponse("bad_request", "The request body wasn't valid JSON.");
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return errorResponse("bad_request", parsed.error.issues[0]?.message ?? "Invalid request.");
  try {
    const corporate = await lookupCorporateFootprint(makeChGet(key, 8_000), parsed.data);
    return okResponse({ corporate });
  } catch (e) {
    if (e instanceof CompaniesHouseError) {
      const code = e.code === "invalid_key" ? "invalid_key" : e.code === "rate_limited" ? "rate_limited" : e.code === "timeout" ? "timeout" : "upstream_error";
      return errorResponse(code, e.message);
    }
    return errorResponse("upstream_error", "Companies House lookup failed.");
  }
}
