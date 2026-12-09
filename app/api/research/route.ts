import { ResearchRequestSchema, hasAnchor } from "@/lib/schema";
import { errorResponse, gate, okResponse, publicLimits, readJson, resolveCompaniesHouseKey, takePublicBudget } from "@/lib/server/guard";
import { missingLlmMessage, resolveLlm, usesServerAiKey, validateLlm } from "@/lib/server/llm";
import { resolveSearchKeys } from "@/lib/server/search";
import { makeChGet } from "@/lib/server/companiesHouse";
import { createDeadline, FieldworkError, makeClient } from "@/lib/server/anthropic";
import { researchProspect } from "@/lib/server/research";

// 60s is the Vercel Hobby limit without Fluid Compute. If Fluid Compute is on,
// you can raise this (and ROUTE_BUDGET_MS in lib/server/anthropic.ts).
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const lim = publicLimits();
  const g = gate(req, "research", { limit: 12 }, { limit: lim.lookupsPer10Min, windowMs: 600_000, perDay: lim.lookupsPerDay });
  if (!g.ok) return g.response;

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (e) {
    return errorResponse("bad_request", e instanceof Error && e.message === "too_large" ? "That request is too large. Trim the pasted notes and try again." : "The request body wasn't valid JSON.");
  }
  const parsed = ResearchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("bad_request", parsed.error.issues[0]?.message ?? "Some fields are missing or invalid.");
  }

  // Never research a bare name: the identity lock needs at least one anchor.
  if (!hasAnchor(parsed.data.prospect)) {
    return errorResponse("bad_request", "Add at least one anchor (role/company, university, LinkedIn, a clue or pasted notes) so Fieldwork never searches a bare name.");
  }

  const visitor = g.access === "public";
  const llm = resolveLlm(req, { publicVisitor: visitor });
  if (!llm) return errorResponse("no_api_key", missingLlmMessage(req));
  const bad = validateLlm(llm);
  if (bad) return errorResponse(bad.code, bad.message);
  if (visitor && usesServerAiKey(req, llm) && !takePublicBudget()) {
    return errorResponse("rate_limited", "The public version has used today's shared lookups. Add your own free Gemini key in Settings, or try again tomorrow.");
  }

  const deadline = createDeadline();
  try {
    const chKey = resolveCompaniesHouseKey(req);
    const chGet = chKey ? makeChGet(chKey, 5_000) : null;
    const deps =
      llm.provider === "anthropic"
        ? { client: makeClient(llm.apiKey), model: llm.model, deadline, chGet }
        : { llm, model: llm.model, deadline, chGet, searchKeys: resolveSearchKeys(req) };
    const dossier = await researchProspect(deps, parsed.data.prospect, parsed.data.context);
    // Public visitors never get phone numbers or emails harvested from the web: contact finding is owner-only.
    return okResponse({ dossier: visitor ? { ...dossier, osintContacts: [] } : dossier });
  } catch (err) {
    if (err instanceof FieldworkError) return errorResponse(err.code, err.message);
    // Log the error type only: never the prospect, key or passcode.
    console.error("research: unexpected error", err instanceof Error ? err.name : typeof err);
    return errorResponse("upstream_error", "Something unexpected went wrong. Try again.");
  }
}
