import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { ErrorCode } from "@/lib/schema";

/**
 * Server-side protection shared by every API route:
 *  - passcode check (constant time) against APP_PASSCODE
 *  - simple in-memory, per-IP rate limiting
 *  - typed JSON error responses
 *
 * Nothing in here logs request bodies, keys or passcodes.
 */

/**
 * The passcode lives only in process.env.APP_PASSCODE; nothing is hard-coded.
 *  - Set:                       every API call must send it.
 *  - Unset, in development:     the check is skipped, so `npm run dev` works out of the box.
 *  - Unset, in production:      everything is LOCKED (no fallback) and the UI says to set it.
 */
export function passcodeConfig() {
  const configured = process.env.APP_PASSCODE?.trim() || "";
  const production = process.env.NODE_ENV === "production";
  return { passcode: configured, missing: !configured, openInDev: !configured && !production, lockedInProd: !configured && production };
}

let warned = false;

/** Constant-time comparison. Hashing first makes both buffers the same length, so length isn't leaked either. */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

export function checkPasscode(req: Request): boolean {
  const cfg = passcodeConfig();
  if (cfg.openInDev) {
    if (!warned) {
      console.warn("Fieldwork: APP_PASSCODE is not set, so the passcode check is off in development. Set it in .env.local.");
      warned = true;
    }
    return true;
  }
  if (cfg.lockedInProd) return false;
  const supplied = req.headers.get("x-app-passcode") ?? "";
  return safeEqual(supplied, cfg.passcode);
}

/* ----------------------------- rate limiting ----------------------------- */

type Bucket = { hits: number[] };
const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

export function clientIp(req: Request): string {
  // Vercel sets x-real-ip itself, so prefer it: a client can't spoof it to dodge the limiter.
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return "unknown";
}

/**
 * Sliding-window limiter. In-memory, so each serverless instance keeps its own
 * count: good enough to stop accidental hammering, not a defence against a
 * determined attacker (the passcode is the real gate).
 */
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  if (now - lastSweep > 5 * 60_000) {
    for (const [k, b] of buckets) {
      if (!b.hits.length || now - b.hits[b.hits.length - 1]! > windowMs) buckets.delete(k);
    }
    lastSweep = now;
  }
  const bucket = buckets.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
  if (bucket.hits.length >= limit) {
    buckets.set(key, bucket);
    const retryAfterMs = windowMs - (now - bucket.hits[0]!);
    return { allowed: false, retryAfterMs };
  }
  bucket.hits.push(now);
  buckets.set(key, bucket);
  return { allowed: true, retryAfterMs: 0 };
}

export function resetRateLimits() {
  buckets.clear();
}

/* ------------------------------ responses -------------------------------- */

const STATUS: Record<ErrorCode, number> = {
  unauthorised: 401,
  rate_limited: 429,
  bad_request: 400,
  no_api_key: 400,
  invalid_key: 401,
  no_credit: 402,
  model_not_found: 404,
  permission_denied: 403,
  anthropic_rate_limited: 429,
  overloaded: 503,
  timeout: 504,
  refusal: 422,
  parse_failed: 502,
  upstream_error: 502,
};

const RETRYABLE: Partial<Record<ErrorCode, boolean>> = {
  rate_limited: true,
  anthropic_rate_limited: true,
  overloaded: true,
  timeout: true,
  parse_failed: true,
  upstream_error: true,
};

export function errorResponse(code: ErrorCode, message: string, headers?: Record<string, string>) {
  return NextResponse.json(
    { ok: false as const, error: { code, message, retryable: RETRYABLE[code] ?? false } },
    { status: STATUS[code], headers: { "Cache-Control": "no-store", ...headers } },
  );
}

export function okResponse<T extends object>(body: T) {
  return NextResponse.json({ ok: true as const, ...body }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * Runs the passcode and rate-limit checks. Returns a Response to send back if
 * the request should be stopped, or null to carry on.
 */
export function guard(req: Request, route: string, limit: number, windowMs = 60_000): Response | null {
  const ip = clientIp(req);
  // Rate-limit failed passcode attempts separately and more tightly, to slow guessing.
  if (passcodeConfig().lockedInProd) {
    return errorResponse("unauthorised", "Fieldwork is locked: set APP_PASSCODE in your Vercel environment variables, then redeploy.");
  }
  if (!checkPasscode(req)) {
    const rl = rateLimit(`auth:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return errorResponse("rate_limited", "Too many wrong passcode attempts. Wait a minute and try again.", {
        "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)),
      });
    }
    return errorResponse("unauthorised", "Wrong or missing passcode.");
  }
  const rl = rateLimit(`${route}:${ip}`, limit, windowMs);
  if (!rl.allowed) {
    return errorResponse("rate_limited", "You're going a bit fast. Wait a few seconds and try again.", {
      "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)),
    });
  }
  return null;
}

/** Reads the Anthropic key and model (legacy helper; v3 routes use resolveLlm). */
export function resolveCredentials(req: Request) {
  const headerKey = req.headers.get("x-anthropic-key")?.trim();
  const headerModel = req.headers.get("x-anthropic-model")?.trim();
  const apiKey = headerKey || process.env.ANTHROPIC_API_KEY?.trim() || "";
  const model = headerModel || process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
  return { apiKey, model, keySource: headerKey ? "browser" : apiKey ? "server" : "none" } as const;
}

/** v2: Companies House key, browser Settings override first, then COMPANIES_HOUSE_API_KEY. */
export function resolveCompaniesHouseKey(req: Request): string {
  const h = req.headers.get("x-companies-house-key")?.trim();
  return (h && /^[A-Za-z0-9\-]{8,80}$/.test(h) ? h : "") || process.env.COMPANIES_HOUSE_API_KEY?.trim() || "";
}

export const DEFAULT_MODEL = "claude-sonnet-5-5";

export async function readJson(req: Request, maxBytes = 1_000_000): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new Error("too_large");
  return JSON.parse(text);
}
