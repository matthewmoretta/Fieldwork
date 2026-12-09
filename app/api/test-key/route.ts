import { errorResponse, guard, okResponse } from "@/lib/server/guard";
import { FieldworkError } from "@/lib/server/anthropic";
import { resolveLlm, testLlm, validateLlm } from "@/lib/server/llm";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** "Test AI key": a tiny call to whichever provider is selected (Claude, Gemini or OpenAI-compatible). */
export async function POST(req: Request) {
  const blocked = guard(req, "test-key", 10);
  if (blocked) return blocked;

  const llm = resolveLlm(req);
  if (!llm) return errorResponse("no_api_key", "No key to test for the selected provider. Paste one into Settings, or set it in your environment variables.");
  const bad = validateLlm(llm);
  if (bad) return errorResponse(bad.code, bad.message);

  try {
    const message = await testLlm(llm);
    return okResponse({ model: llm.model, message });
  } catch (err) {
    if (err instanceof FieldworkError) return errorResponse(err.code, err.message);
    return errorResponse("upstream_error", "The test call failed for an unknown reason.");
  }
}
