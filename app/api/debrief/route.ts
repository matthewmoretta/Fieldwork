import { DebriefRequestSchema } from "@/lib/schema";
import { errorResponse, guard, okResponse, readJson, resolveCredentials } from "@/lib/server/guard";
import { createDeadline, FieldworkError, isValidModelSlug, makeClient } from "@/lib/server/anthropic";
import { aiDebrief } from "@/lib/server/debrief";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = guard(req, "debrief", 30);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (e) {
    return errorResponse("bad_request", e instanceof Error && e.message === "too_large" ? "That request is too large." : "The request body wasn't valid JSON.");
  }
  const parsed = DebriefRequestSchema.safeParse(body);
  if (!parsed.success) return errorResponse("bad_request", parsed.error.issues[0]?.message ?? "Invalid debrief.");

  const { apiKey, model } = resolveCredentials(req);
  if (!apiKey) return errorResponse("no_api_key", "No Anthropic API key found. Demo Mode formats notes offline.");
  if (!isValidModelSlug(model)) return errorResponse("model_not_found", `"${model}" doesn't look like a valid model slug.`);

  try {
    const debrief = await aiDebrief(makeClient(apiKey), model, createDeadline(), parsed.data);
    return okResponse({ debrief });
  } catch (err) {
    if (err instanceof FieldworkError) return errorResponse(err.code, err.message);
    console.error("debrief: unexpected error", err instanceof Error ? err.name : typeof err);
    return errorResponse("upstream_error", "Something unexpected went wrong. Try again.");
  }
}
