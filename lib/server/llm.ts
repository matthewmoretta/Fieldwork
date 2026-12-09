import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { FieldworkError, isValidModelSlug, mapAnthropicError } from "./anthropic";
import { cleanSecret, envKey, envProvider, envValue, keyFrom, openaiEnvSource } from "./env";

/**
 * Provider-agnostic text completion for everything except Anthropic's web-search
 * research turn (which keeps its own path in research.ts):
 *   - anthropic : Claude via the official SDK
 *   - gemini    : Google AI Studio REST (generateContent), free tier
 *   - openai    : any OpenAI-compatible /chat/completions API (Groq, OpenRouter…)
 * No extra dependencies: Gemini and OpenAI-compatible calls use fetch.
 */

export const PROVIDERS = ["anthropic", "gemini", "openai"] as const;
export type Provider = (typeof PROVIDERS)[number];

export type LlmConfig = { provider: Provider; apiKey: string; model: string; baseUrl?: string };

export const DEFAULT_MODELS: Record<Provider, string> = {
  anthropic: "claude-sonnet-5-5",
  gemini: "gemini-3.5-flash-lite",
  openai: "llama-3.3-70b-versatile",
};
export const DEFAULT_OPENAI_BASE = "https://api.groq.com/openai/v1";

export const PROVIDER_LABEL: Record<Provider, string> = {
  anthropic: "Anthropic Claude",
  gemini: "Google Gemini",
  openai: "OpenAI-compatible",
};

/**
 * A user-supplied base URL is fetched by the server, so it must be https and must
 * not point at private or internal hosts (no SSRF into the hosting network).
 */
export function safeBaseUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:") return null;
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h.endsWith(".localhost") ||
      h.endsWith(".internal") ||
      h.endsWith(".local") ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h.startsWith("[") ||
      h === "metadata.google.internal"
    )
      return null;
    return u.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export const OPENROUTER_BASE = "https://openrouter.ai/api/v1";
export const OPENROUTER_FREE_MODEL = "meta-llama/llama-3.3-70b-instruct:free";

/** The provider the request wants: the browser's choice, then AI_PROVIDER, else null (= auto). */
export function wantedProvider(req: Request): Provider | null {
  const h = (req.headers.get("x-ai-provider") ?? "").trim().toLowerCase();
  if ((PROVIDERS as readonly string[]).includes(h)) return h as Provider;
  return envProvider();
}

/**
 * Works out which AI provider and key to use. For every field the browser's
 * Settings win and process.env fills any gap, so keys kept only in Vercel
 * environment variables work with blank Settings.
 */
/**
 * `publicVisitor`: an anonymous visitor. They never get the owner's Claude key (paid), and when a request
 * would use the owner's server key they can't point it at their own base URL, so the key can't be redirected.
 */
export function resolveLlm(req: Request, opts: { publicVisitor?: boolean } = {}): LlmConfig | null {
  const h = (k: string) => cleanSecret(req.headers.get(k));
  const candidates: Record<Provider, LlmConfig | null> = {
    anthropic: (() => {
      const apiKey = opts.publicVisitor ? h("x-anthropic-key") : keyFrom(req, "x-anthropic-key", "anthropic");
      return apiKey ? { provider: "anthropic", apiKey, model: h("x-anthropic-model") || envValue("ANTHROPIC_MODEL") || DEFAULT_MODELS.anthropic } : null;
    })(),
    gemini: (() => {
      const apiKey = keyFrom(req, "x-gemini-key", "gemini");
      return apiKey ? { provider: "gemini", apiKey, model: h("x-gemini-model") || envValue("GEMINI_MODEL") || DEFAULT_MODELS.gemini } : null;
    })(),
    openai: (() => {
      const headerKey = h("x-openai-key");
      const apiKey = headerKey || envKey("openai");
      // Default base follows where the key came from: OPENROUTER_API_KEY means OpenRouter, otherwise Groq.
      const fromEnv = headerKey ? null : openaiEnvSource();
      const defaultBase = fromEnv === "OPENROUTER_API_KEY" ? OPENROUTER_BASE : DEFAULT_OPENAI_BASE;
      const headerBase = opts.publicVisitor && !headerKey ? "" : h("x-openai-base");
      const base = safeBaseUrl(headerBase || envValue("OPENAI_COMPAT_BASE_URL") || defaultBase);
      const defaultModel = base?.includes("openrouter.ai") ? OPENROUTER_FREE_MODEL : DEFAULT_MODELS.openai;
      return apiKey && base ? { provider: "openai", apiKey, model: h("x-openai-model") || envValue("OPENAI_COMPAT_MODEL") || defaultModel, baseUrl: base } : null;
    })(),
  };
  const wanted = wantedProvider(req);
  // A public visitor whose chosen provider has no usable key falls back to the free ones.
  if (wanted && (candidates[wanted] || !opts.publicVisitor)) return candidates[wanted];
  return candidates.anthropic ?? candidates.gemini ?? candidates.openai;
}

/** True when the chosen AI key came from the server's environment rather than the visitor's browser. */
export function usesServerAiKey(req: Request, cfg: LlmConfig): boolean {
  const header = { anthropic: "x-anthropic-key", gemini: "x-gemini-key", openai: "x-openai-key" }[cfg.provider];
  return !cleanSecret(req.headers.get(header));
}

/** A specific "no key" message: which provider, and both ways to fix it. */
export function missingLlmMessage(req: Request): string {
  const wanted = wantedProvider(req);
  const env: Record<Provider, string> = { anthropic: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", openai: "OPENAI_COMPAT_API_KEY (or GROQ_API_KEY / OPENROUTER_API_KEY)" };
  if (wanted) return `No AI key found for ${PROVIDER_LABEL[wanted]}: paste one in Settings, or set ${env[wanted]} in Vercel and redeploy.`;
  return "No AI key found: paste one in Settings (Gemini's free tier works), or set GEMINI_API_KEY in Vercel and redeploy. Or turn on Demo Mode.";
}

export function validateLlm(cfg: LlmConfig): FieldworkError | null {
  if (!isValidModelSlug(cfg.model)) return new FieldworkError("model_not_found", `"${cfg.model}" doesn't look like a valid model name.`);
  return null;
}

/* --------------------------------- errors --------------------------------- */

function redact(s: string) {
  return s.replace(/(sk-ant-|sk-or-v1-|sk-|gsk_|AIza|AQ\.)[A-Za-z0-9_.\-]+/g, "[redacted]").slice(0, 300);
}

function httpError(provider: Provider, model: string, status: number, body: string): FieldworkError {
  const lower = body.toLowerCase();
  const name = PROVIDER_LABEL[provider];
  if (status === 401 || lower.includes("api_key_invalid") || lower.includes("invalid api key") || lower.includes("invalid_api_key"))
    return new FieldworkError("invalid_key", `${name} says the API key is invalid. Check it in Settings.`);
  if (status === 403) return new FieldworkError("permission_denied", `${name} refused access: ${redact(body)}`);
  if (status === 404 || lower.includes("model_not_found") || lower.includes("is not found") || lower.includes("does not exist"))
    return new FieldworkError("model_not_found", `${name} doesn't recognise the model "${model}". Check the model name in Settings.`);
  if (status === 402 || lower.includes("insufficient") || lower.includes("credit") || lower.includes("billing"))
    return new FieldworkError("no_credit", `${name}: no credit or quota left on this key.`);
  if (status === 429 || lower.includes("resource_exhausted") || lower.includes("rate limit"))
    return new FieldworkError("anthropic_rate_limited", `${name}'s free-tier rate limit was hit. Wait a minute and try again.`);
  if (status >= 500) return new FieldworkError("overloaded", `${name} is having problems (${status}). Try again shortly.`);
  return new FieldworkError("upstream_error", `${name} returned an error (${status}): ${redact(body)}`);
}

async function fetchJson(url: string, init: RequestInit, timeoutMs: number, provider: Provider, model: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), Math.max(1_000, timeoutMs));
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
    const text = await res.text();
    if (!res.ok) throw httpError(provider, model, res.status, text);
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new FieldworkError("upstream_error", `${PROVIDER_LABEL[provider]} sent back something that wasn't JSON.`);
    }
  } catch (e) {
    if (e instanceof FieldworkError) throw e;
    if (e instanceof Error && e.name === "AbortError") throw new FieldworkError("timeout", `${PROVIDER_LABEL[provider]} took too long to answer.`);
    throw new FieldworkError("upstream_error", `Couldn't reach ${PROVIDER_LABEL[provider]}.`);
  } finally {
    clearTimeout(t);
  }
}

/* ------------------------------- completion ------------------------------- */

/** "minimal" is fastest; models that don't accept it fall back to "low" automatically. Ignored before Gemini 3. */
export type ThinkingLevel = "minimal" | "low";
export type CompleteOptions = { system: string; user: string; maxTokens: number; json?: boolean; timeoutMs: number; temperature?: number; thinkingLevel?: ThinkingLevel };

/** Gemini 3 or later (gemini-3-flash, gemini-3.5-flash-lite, …). Aliases such as gemini-flash-latest count as unknown. */
export function isGemini3Plus(model: string): boolean {
  const m = /^(?:models\/)?gemini-(\d+)(?:\.\d+)?-/i.exec(model.trim());
  return Boolean(m && Number(m[1]) >= 3);
}
export type CompleteResult = { text: string; finish: "stop" | "length" | "refusal" | "other" };

export async function complete(cfg: LlmConfig, o: CompleteOptions): Promise<CompleteResult> {
  if (cfg.provider === "anthropic") {
    const client = new Anthropic({ apiKey: cfg.apiKey, maxRetries: 0 });
    try {
      const res = await client.messages.create(
        { model: cfg.model, max_tokens: o.maxTokens, system: o.system, messages: [{ role: "user", content: o.user }] },
        { timeout: Math.max(1_000, o.timeoutMs) },
      );
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      return { text, finish: res.stop_reason === "max_tokens" ? "length" : res.stop_reason === "refusal" ? "refusal" : "stop" };
    } catch (e) {
      throw mapAnthropicError(e, cfg.model);
    }
  }

  if (cfg.provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
    const g3 = isGemini3Plus(cfg.model);
    const body = (level: ThinkingLevel | undefined) => ({
      systemInstruction: { parts: [{ text: o.system }] },
      contents: [{ role: "user", parts: [{ text: o.user }] }],
      generationConfig: {
        // Gemini 2.5+ "thinks" inside the output budget, so leave generous headroom.
        maxOutputTokens: Math.max(o.maxTokens * 2, 8_192),
        // Google advises leaving Gemini 3 at its default temperature (1.0): lower values can make it loop until the output limit.
        ...(g3 ? {} : { temperature: o.temperature ?? 0.4 }),
        ...(g3 && level ? { thinkingConfig: { thinkingLevel: level } } : {}),
        ...(o.json ? { responseMimeType: "application/json" } : {}),
      },
    });
    const send = (level: ThinkingLevel | undefined, timeoutMs: number) =>
      fetchJson(url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey }, body: JSON.stringify(body(level)) }, timeoutMs, "gemini", cfg.model);
    const started = Date.now();
    let json: Record<string, unknown>;
    try {
      json = await send(o.thinkingLevel, o.timeoutMs);
    } catch (e) {
      // Some Gemini 3 models (3.1 Pro, 3.7 Flash) reject "minimal": retry once at "low", within the same time budget.
      if (g3 && o.thinkingLevel === "minimal" && e instanceof FieldworkError && e.code === "upstream_error" && /thinking/i.test(e.message)) {
        json = await send("low", o.timeoutMs - (Date.now() - started));
      } else throw e;
    }
    const block = (json.promptFeedback as { blockReason?: string } | undefined)?.blockReason;
    if (block) return { text: "", finish: "refusal" };
    const cand = (json.candidates as { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[] | undefined)?.[0];
    const text = (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    const fr = cand?.finishReason ?? "STOP";
    return { text, finish: fr === "MAX_TOKENS" ? "length" : ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "RECITATION"].includes(fr) ? "refusal" : "stop" };
  }

  // OpenAI-compatible (Groq, OpenRouter, …)
  const url = `${cfg.baseUrl}/chat/completions`;
  const headers: Record<string, string> = { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` };
  if (cfg.baseUrl?.includes("openrouter.ai")) {
    headers["x-title"] = "Fieldwork";
  }
  const payload = (withFormat: boolean) => ({
    model: cfg.model,
    max_tokens: o.maxTokens,
    temperature: o.temperature ?? 0.4,
    messages: [
      { role: "system", content: o.system },
      { role: "user", content: o.user },
    ],
    ...(withFormat && o.json ? { response_format: { type: "json_object" } } : {}),
  });
  let json: Record<string, unknown>;
  try {
    json = await fetchJson(url, { method: "POST", headers, body: JSON.stringify(payload(true)) }, o.timeoutMs, "openai", cfg.model);
  } catch (e) {
    // Some free models don't support JSON mode; retry once without it.
    if (o.json && e instanceof FieldworkError && e.code === "upstream_error" && /response_format|json/i.test(e.message)) {
      json = await fetchJson(url, { method: "POST", headers, body: JSON.stringify(payload(false)) }, o.timeoutMs, "openai", cfg.model);
    } else throw e;
  }
  const choice = (json.choices as { message?: { content?: string | null }; finish_reason?: string }[] | undefined)?.[0];
  return { text: choice?.message?.content ?? "", finish: choice?.finish_reason === "length" ? "length" : choice?.finish_reason === "content_filter" ? "refusal" : "stop" };
}

/** Tiny call used by the Settings "Test AI key" button. */
export async function testLlm(cfg: LlmConfig): Promise<string> {
  const r = await complete(cfg, { system: "Reply with the single word OK.", user: "Say OK.", maxTokens: 16, timeoutMs: 20_000, temperature: 0 });
  if (r.finish === "refusal") throw new FieldworkError("refusal", `${PROVIDER_LABEL[cfg.provider]} answered, but refused the test prompt.`);
  return `Success: ${PROVIDER_LABEL[cfg.provider]} answered using ${cfg.model}.`;
}
