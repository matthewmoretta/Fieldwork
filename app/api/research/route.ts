import { ResearchRequestSchema, hasAnchor } from "@/lib/schema";
import { errorResponse, guard, okResponse, readJson, resolveCompaniesHouseKey, resolveCredentials } from "@/lib/server/guard";
import { makeChGet } from "@/lib/server/companiesHouse";
import { createDeadline, FieldworkError, isValidModelSlug, makeClient } from "@/lib/server/anthropic";
import { researchProspect } from "@/lib/server/research";

// 60s is the Vercel Hobby limit without Fluid Compute. If Fluid Compute is on,
// you can raise this (and ROUTE_BUDGET_MS in lib/server/anthropic.ts).
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = guard(req, "research", 12);
  if (blocked) return blocked;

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

  const { apiKey, model } = resolveCredentials(req);
  if (!apiKey) return errorResponse("no_api_key", "No Anthropic API key found. Add one in Settings, or turn on Demo Mode.");
  if (!isValidModelSlug(model)) return errorResponse("model_not_found", `"${model}" doesn't look like a valid model slug.`);

  const deadline = createDeadline();
  try {
    const chKey = resolveCompaniesHouseKey(req);
    const chGet = chKey ? makeChGet(chKey, 5_000) : null;
    const dossier = await researchProspect({ client: makeClient(apiKey), model, deadline, chGet }, parsed.data.prospect, parsed.data.context);
    return okResponse({ dossier });
  } catch (err) {
    if (err instanceof FieldworkError) return errorResponse(err.code, err.message);
    // Log the error type only: never the prospect, key or passcode.
    console.error("research: unexpected error", err instanceof Error ? err.name : typeof err);
    return errorResponse("upstream_error", "Something unexpected went wrong. Try again.");
  }
}
