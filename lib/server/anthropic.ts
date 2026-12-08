import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ErrorCode } from "@/lib/schema";

/**
 * Timing budget.
 *
 * Every API route exports `maxDuration = 60` (the Vercel Hobby limit without
 * Fluid Compute). We give the Anthropic SDK a request timeout just under that,
 * so a slow web search fails with a clear "timed out" error that we can show,
 * instead of Vercel killing the function silently.
 *
 * If Fluid Compute is enabled on your Vercel project you can raise both this
 * number and each route's `maxDuration` (up to 300s on Hobby, 800s on Pro).
 */
export const ROUTE_BUDGET_MS = 57_000;
export const SAFETY_MARGIN_MS = 1_500;

export function createDeadline(budgetMs = ROUTE_BUDGET_MS) {
  const start = Date.now();
  return {
    remaining: () => budgetMs - (Date.now() - start) - SAFETY_MARGIN_MS,
    elapsed: () => Date.now() - start,
  };
}
export type Deadline = ReturnType<typeof createDeadline>;

export function makeClient(apiKey: string) {
  // maxRetries 0: we control retries ourselves so the time budget holds.
  return new Anthropic({ apiKey, maxRetries: 0 });
}

export class FieldworkError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const MODEL_SLUG = /^[a-zA-Z0-9][a-zA-Z0-9._:@\-]{1,100}$/;
export function isValidModelSlug(slug: string) {
  return MODEL_SLUG.test(slug);
}

/**
 * Maps SDK errors to plain-English, typed errors for the UI. Never includes
 * the key itself, and never forwards raw request bodies.
 */
export function mapAnthropicError(err: unknown, model: string): FieldworkError {
  if (err instanceof FieldworkError) return err;
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return new FieldworkError(
      "timeout",
      "The research took longer than the 60-second limit and was stopped. Try again, or add a disambiguation clue so fewer searches are needed.",
    );
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new FieldworkError("upstream_error", "Couldn't reach Anthropic. Check your connection and try again.");
  }
  if (err instanceof Anthropic.APIError) {
    const raw = extractMessage(err);
    const lower = raw.toLowerCase();
    if (err.status === 401) return new FieldworkError("invalid_key", "Invalid API key. Check it in Settings or in your Vercel environment variables.");
    if (err.status === 403) return new FieldworkError("permission_denied", `This key isn't allowed to do that: ${raw}`);
    if (err.status === 404 || lower.includes("model:") || lower.includes("not_found")) {
      return new FieldworkError("model_not_found", `Model not found: "${model}". Check the model slug in Settings.`);
    }
    if (lower.includes("credit balance") || lower.includes("billing")) {
      return new FieldworkError("no_credit", "Your Anthropic account has no credit left. Add credit at console.anthropic.com → Billing.");
    }
    if (err.status === 429) return new FieldworkError("anthropic_rate_limited", "Anthropic's rate limit was hit. Wait a moment and try again.");
    if (err.status === 529 || err.status === 503) return new FieldworkError("overloaded", "Anthropic is busy right now. Try again in a minute.");
    if (err.status === 400) return new FieldworkError("bad_request", `Anthropic rejected the request: ${raw}`);
    return new FieldworkError("upstream_error", `Anthropic returned an error (${err.status ?? "unknown"}): ${raw}`);
  }
  if (err instanceof Error && err.name === "AbortError") {
    return new FieldworkError("timeout", "The request was stopped because it ran out of time.");
  }
  return new FieldworkError("upstream_error", "Something went wrong talking to Anthropic.");
}

function extractMessage(err: InstanceType<typeof Anthropic.APIError>): string {
  const body = err.error as { error?: { message?: unknown } } | undefined;
  const msg = body?.error?.message;
  const text = typeof msg === "string" ? msg : err.message;
  // Belt and braces: never echo anything that looks like a key.
  return text.replace(/sk-ant-[A-Za-z0-9_\-]+/g, "[redacted]").slice(0, 300);
}

/** A tiny call to check that the key, credit and model all work. */
export async function testKey(apiKey: string, model: string) {
  const client = makeClient(apiKey);
  try {
    await client.messages.create(
      { model, max_tokens: 1, messages: [{ role: "user", content: "Reply with OK." }] },
      { timeout: 20_000 },
    );
  } catch (err) {
    throw mapAnthropicError(err, model);
  }
}
