import { errorResponse, guard, okResponse, resolveCredentials } from "@/lib/server/guard";
import { FieldworkError, isValidModelSlug, testKey } from "@/lib/server/anthropic";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = guard(req, "test-key", 10);
  if (blocked) return blocked;

  const { apiKey, model, keySource } = resolveCredentials(req);
  if (!apiKey) return errorResponse("no_api_key", "No key to test. Paste one into Settings, or set ANTHROPIC_API_KEY.");
  if (!isValidModelSlug(model)) return errorResponse("model_not_found", `"${model}" doesn't look like a valid model slug.`);

  try {
    await testKey(apiKey, model);
    const where = keySource === "browser" ? "the key saved in this browser" : "the server's ANTHROPIC_API_KEY";
    return okResponse({ model, message: `Success: ${where} works with ${model}.` });
  } catch (err) {
    if (err instanceof FieldworkError) return errorResponse(err.code, err.message);
    return errorResponse("upstream_error", "The test call failed for an unknown reason.");
  }
}
