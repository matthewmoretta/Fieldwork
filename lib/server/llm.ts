import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { FieldworkError, isValidModelSlug, mapAnthropicError } from "./anthropic";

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
  gemini: "gemini-2.5-flash",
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

/** Works out which AI provider and key to use: the browser's Settings first, then env. */
export function resolveLlm(req: Request): LlmConfig | null {
  const h = (k: string) => req.headers.get(k)?.trim() || "";
  const env = (k: string) => process.env[k]?.trim() || "";
  const candidates: Record<Provider, LlmConfig | null> = {
    anthropic: (() => {
      const apiKey = h("x-anthropic-key") || env("ANTHROPIC_API_KEY");
      return apiKey ? { provider: "anthropic", apiKey, model: h("x-anthropic-model") || env("ANTHROPIC_MODEL") || DEFAULT_MODELS.anthropic } : null;
    })(),
    gemini: (() => {
      const apiKey = h("x-gemini-key") || env("GEMINI_API_KEY");
      return apiKey ? { provider: "gemini", apiKey, model: h("x-gemini-model") || env("GEMINI_MODEL") || DEFAULT_MODELS.gemini } : null;
    })(),
    openai: (() => {
      const apiKey = h("x-openai-key") || env("OPENAI_COMPAT_API_KEY");
      const base = safeBaseUrl(h("x-openai-base") || env("OPENAI_COMPAT_BASE_URL") || DEFAULT_OPENAI_BASE);
      return apiKey && base ? { provider: "openai", apiKey, model: h("x-openai-model") || env("OPENAI_COMPAT_MODEL") || DEFAULT_MODELS.openai, baseUrl: base } : null;
    })(),
  };
  const wanted = (h("x-ai-provider") || env("AI_PROVIDER")) as Provider;
  if ((PROVIDERS as readonly string[]).includes(wanted)) return candidates[wanted];
  return candidates.anthropic ?? candidates.gemini ?? candidates.openai;
}

export function validateLlm(cfg: LlmConfig): FieldworkError | null {
  if (!isValidModelSlug(cfg.model)) return new FieldworkError("model_not_found", `"${cfg.model}" doesn't look like a valid model name.`);
  return null;
}

/* --------------------------------- errors --------------------------------- */

function redact(s: string) {
  return s.replace(/(sk-ant-|sk-|gsk_|AIza|sk-or-v1-)[A-Za-z0-9_\-]+/g, "[redacted]").slice(0, 300);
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

export type CompleteOptions = { system: string; user: string; maxTokens: number; json?: boolean; timeoutMs: number; temperature?: number };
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
    const body = {
      systemInstruction: { parts: [{ text: o.system }] },
      contents: [{ role: "user", parts: [{ text: o.user }] }],
      generationConfig: {
        // Gemini 2.5+ "thinks" inside the output budget, so leave generous headroom.
        maxOutputTokens: Math.max(o.maxTokens * 2, 8_192),
        temperature: o.temperature ?? 0.4,
        ...(o.json ? { responseMimeType: "application/json" } : {}),
      },
    };
    const json = await fetchJson(url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey }, body: JSON.stringify(body) }, o.timeoutMs, "gemini", cfg.model);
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
