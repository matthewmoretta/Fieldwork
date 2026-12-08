import { ResearchRequestSchema } from "@/lib/schema";
import { errorResponse, guard, okResponse, readJson, resolveCredentials } from "@/lib/server/guard";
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
  } catch {
    return errorResponse("bad_request", "The request body wasn't valid JSON.");
  }
  const parsed = ResearchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("bad_request", parsed.error.issues[0]?.message ?? "Some fields are missing or invalid.");
  }

  const { apiKey, model } = resolveCredentials(req);
  if (!apiKey) return errorResponse("no_api_key", "No Anthropic API key found. Add one in Settings, or turn on Demo Mode.");
  if (!isValidModelSlug(model)) return errorResponse("model_not_found", `"${model}" doesn't look like a valid model slug.`);

  const deadline = createDeadline();
  try {
    const dossier = await researchProspect({ client: makeClient(apiKey), model, deadline }, parsed.data.prospect, parsed.data.context);
    return okResponse({ dossier });
  } catch (err) {
    if (err instanceof FieldworkError) return errorResponse(err.code, err.message);
    // Log the error type only: never the prospect, key or passcode.
    console.error("research: unexpected error", err instanceof Error ? err.name : typeof err);
    return errorResponse("upstream_error", "Something unexpected went wrong. Try again.");
  }
}
