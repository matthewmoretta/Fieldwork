import { DebriefRequestSchema } from "@/lib/schema";
import { errorResponse, gate, okResponse, readJson } from "@/lib/server/guard";
import { missingLlmMessage, resolveLlm, validateLlm } from "@/lib/server/llm";
import { createDeadline, FieldworkError } from "@/lib/server/anthropic";
import { aiDebrief } from "@/lib/server/debrief";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const g = gate(req, "debrief", { limit: 30 }, { limit: 20, windowMs: 3_600_000 });
  if (!g.ok) return g.response;

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (e) {
    return errorResponse("bad_request", e instanceof Error && e.message === "too_large" ? "That request is too large." : "The request body wasn't valid JSON.");
  }
  const parsed = DebriefRequestSchema.safeParse(body);
  if (!parsed.success) return errorResponse("bad_request", parsed.error.issues[0]?.message ?? "Invalid debrief.");

  const llm = resolveLlm(req, { publicVisitor: g.access === "public" });
  if (!llm) return errorResponse("no_api_key", missingLlmMessage(req));
  const bad = validateLlm(llm);
  if (bad) return errorResponse(bad.code, bad.message);

  try {
    const debrief = await aiDebrief(llm, createDeadline(), parsed.data);
    return okResponse({ debrief });
  } catch (err) {
    if (err instanceof FieldworkError) return errorResponse(err.code, err.message);
    console.error("debrief: unexpected error", err instanceof Error ? err.name : typeof err);
    return errorResponse("upstream_error", "Something unexpected went wrong. Try again.");
  }
}
