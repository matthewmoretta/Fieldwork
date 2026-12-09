import { errorResponse, gate, okResponse } from "@/lib/server/guard";
import { FieldworkError } from "@/lib/server/anthropic";
import { missingLlmMessage, resolveLlm, testLlm, usesServerAiKey, validateLlm } from "@/lib/server/llm";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** "Test AI key": a tiny call to whichever provider is selected (Claude, Gemini or OpenAI-compatible). */
export async function POST(req: Request) {
  const g = gate(req, "test-key", { limit: 10 }, { limit: 5, windowMs: 600_000 });
  if (!g.ok) return g.response;

  const llm = resolveLlm(req, { publicVisitor: g.access === "public" });
  if (llm && g.access === "public" && usesServerAiKey(req, llm)) {
    return errorResponse("owner_only", "Only the site owner can test the server's key. Paste your own key to test it.");
  }
  if (!llm) return errorResponse("no_api_key", missingLlmMessage(req));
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
