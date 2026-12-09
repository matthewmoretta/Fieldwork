import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanSecret, envFlags, envKey, envProvider } from "@/lib/server/env";
import { complete, missingLlmMessage, resolveLlm } from "@/lib/server/llm";
import { resolveSearchKeys } from "@/lib/server/search";
import { resolveDbKeys } from "@/lib/server/b2bFetch";
import { resolveCompaniesHouseKey, resetRateLimits } from "@/lib/server/guard";
import { POST as envStatus } from "@/app/api/env-status/route";
import { POST as status } from "@/app/api/status/route";
import { POST as testServiceRoute } from "@/app/api/test-service/route";
import { POST as research } from "@/app/api/research/route";
import { aiConfigured, aiPreflight, dbConfigured, effectiveProvider, type AppState } from "@/lib/client/store";
import { DEFAULT_SETTINGS } from "@/lib/client/types";

const KEYS = ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "OPENAI_COMPAT_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "OPENAI_COMPAT_BASE_URL", "OPENAI_COMPAT_MODEL", "GEMINI_MODEL", "AI_PROVIDER", "TAVILY_API_KEY", "EXA_API_KEY", "BRAVE_SEARCH_API_KEY", "BRAVE_API_KEY", "APOLLO_API_KEY", "PROSPEO_API_KEY", "HUNTER_API_KEY", "LUSHA_API_KEY", "COMPANIES_HOUSE_API_KEY", "VERCEL_ENV"];
let saved: Record<string, string | undefined> = {};
beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
  resetRateLimits();
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

const req = (h: Record<string, string> = {}) => new Request("http://x/api", { method: "POST", headers: { "x-app-passcode": "vitest-only-passcode", "content-type": "application/json", ...h }, body: "{}" });

describe("env registry", () => {
  it("cleans values pasted with quotes, spaces or newlines", () => {
    expect(cleanSecret(' "AIzaSecret123"\n')).toBe("AIzaSecret123");
    expect(cleanSecret("'tvly-abc'")).toBe("tvly-abc");
    expect(cleanSecret("  \r\n ")).toBe("");
  });
  it("accepts the documented name and the aliases", () => {
    process.env.BRAVE_API_KEY = "brave-alias";
    expect(envKey("brave")).toBe("brave-alias");
    process.env.BRAVE_SEARCH_API_KEY = "brave-main";
    expect(envKey("brave")).toBe("brave-main"); // documented name wins
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "g-alias";
    expect(envKey("gemini")).toBe("g-alias");
  });
  it("reports booleans only, never values", () => {
    process.env.GEMINI_API_KEY = "AQ.secret-gemini-value";
    process.env.TAVILY_API_KEY = "tvly-secret";
    process.env.LUSHA_API_KEY = "lusha-secret";
    const flags = envFlags();
    expect(flags).toMatchObject({ gemini: true, tavily: true, lusha: true, exa: false, apollo: false });
    expect(Object.values(flags).every((v) => typeof v === "boolean")).toBe(true);
    expect(JSON.stringify(flags)).not.toMatch(/secret|AQ\.|tvly/);
  });
  it("normalises AI_PROVIDER, including friendly aliases", () => {
    process.env.AI_PROVIDER = " Gemini ";
    expect(envProvider()).toBe("gemini");
    process.env.AI_PROVIDER = "groq";
    expect(envProvider()).toBe("openai");
    process.env.AI_PROVIDER = "nonsense";
    expect(envProvider()).toBeNull();
  });
});

describe("process.env fallbacks when the browser sends no key", () => {
  it("AI: Gemini from GEMINI_API_KEY with blank Settings, browser key overrides env", () => {
    process.env.GEMINI_API_KEY = "AQ.env-key";
    process.env.AI_PROVIDER = "gemini";
    expect(resolveLlm(req())).toMatchObject({ provider: "gemini", apiKey: "AQ.env-key", model: "gemini-3.5-flash-lite" });
    expect(resolveLlm(req({ "x-gemini-key": "AIza-browser" }))!.apiKey).toBe("AIza-browser");
    // Browser picks Gemini, only the server has the key: still works.
    delete process.env.AI_PROVIDER;
    expect(resolveLlm(req({ "x-ai-provider": "gemini" }))).toMatchObject({ provider: "gemini", apiKey: "AQ.env-key" });
  });
  it("AI: OPENROUTER_API_KEY alone picks OpenRouter's base URL and a free model; GROQ_API_KEY picks Groq", () => {
    process.env.OPENROUTER_API_KEY = "sk-or-v1-x";
    expect(resolveLlm(req({ "x-ai-provider": "openai" }))).toMatchObject({ baseUrl: "https://openrouter.ai/api/v1", model: "meta-llama/llama-3.3-70b-instruct:free" });
    delete process.env.OPENROUTER_API_KEY;
    process.env.GROQ_API_KEY = "gsk_x";
    expect(resolveLlm(req({ "x-ai-provider": "openai" }))).toMatchObject({ baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" });
  });
  it("AI: names the provider and both fixes when nothing is configured", () => {
    expect(resolveLlm(req({ "x-ai-provider": "gemini" }))).toBeNull();
    expect(missingLlmMessage(req({ "x-ai-provider": "gemini" }))).toBe("No AI key found for Google Gemini: paste one in Settings, or set GEMINI_API_KEY in Vercel and redeploy.");
  });
  it("search: Tavily, Exa and Brave (BRAVE_API_KEY alias) from env", () => {
    process.env.TAVILY_API_KEY = "t";
    process.env.EXA_API_KEY = "e";
    process.env.BRAVE_API_KEY = "b";
    expect(resolveSearchKeys(req())).toEqual({ Tavily: "t", Exa: "e", Brave: "b" });
    expect(resolveSearchKeys(req({ "x-exa-key": "browser-exa" })).Exa).toBe("browser-exa");
  });
  it("databases and Companies House from env", () => {
    process.env.APOLLO_API_KEY = "a";
    process.env.PROSPEO_API_KEY = "p";
    process.env.HUNTER_API_KEY = "h";
    process.env.LUSHA_API_KEY = '"l"';
    process.env.COMPANIES_HOUSE_API_KEY = "ch-key";
    expect(resolveDbKeys(req())).toEqual({ Apollo: "a", Prospeo: "p", Hunter: "h", Lusha: "l" });
    expect(resolveCompaniesHouseKey(req())).toBe("ch-key");
  });
});

describe("Gemini AQ.* keys", () => {
  it("authenticate with the x-goog-api-key header, never in the URL", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "OK" }] }, finishReason: "STOP" }] })));
    vi.stubGlobal("fetch", f);
    await complete({ provider: "gemini", apiKey: "AQ.Ab8RN6LkTestKey_-x.y", model: "gemini-2.5-flash" }, { system: "s", user: "u", maxTokens: 10, timeoutMs: 1000 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("AQ.Ab8RN6LkTestKey_-x.y");
    expect(url).not.toContain("key=");
    expect(url).not.toContain("AQ.");
  });
  it("are redacted from error messages", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad request for AQ.Ab8RN6LkSecret", { status: 418 })));
    await expect(complete({ provider: "gemini", apiKey: "AQ.Ab8RN6LkSecret", model: "m" }, { system: "s", user: "u", maxTokens: 10, timeoutMs: 1000 })).rejects.toSatisfy(
      (e: unknown) => e instanceof Error && !e.message.includes("Ab8RN6LkSecret") && e.message.includes("[redacted]"),
    );
  });
});

describe("capability endpoints", () => {
  it("/api/env-status: passcode required, booleans only", async () => {
    process.env.GEMINI_API_KEY = "AQ.top-secret";
    process.env.BRAVE_API_KEY = "brave-top-secret";
    process.env.AI_PROVIDER = "gemini";
    process.env.PUBLIC_ACCESS = "off";
    expect((await envStatus(new Request("http://x", { method: "POST" }))).status).toBe(401);
    delete process.env.PUBLIC_ACCESS;
    const r = await envStatus(req());
    const text = await r.text();
    expect(text).not.toMatch(/secret|AQ\./);
    const body = JSON.parse(text) as { env: Record<string, boolean>; provider: string };
    expect(body.env).toMatchObject({ gemini: true, brave: true, tavily: false, anthropic: false });
    expect(body.provider).toBe("gemini");
  });
  it("/api/env-status reports VERCEL_ENV (not a secret) and ignores junk values", async () => {
    process.env.VERCEL_ENV = "preview";
    expect(((await (await envStatus(req())).json()) as { deployment: string }).deployment).toBe("preview");
    process.env.VERCEL_ENV = "something-else";
    expect(((await (await envStatus(req())).json()) as { deployment: unknown }).deployment).toBeNull();
  });
  it("/api/status carries the same flags for the unlock step", async () => {
    process.env.HUNTER_API_KEY = "hunter-top-secret";
    const text = await (await status(req())).text();
    expect(text).not.toContain("hunter-top-secret");
    expect(JSON.parse(text).env.hunter).toBe(true);
    expect(JSON.parse(text).serverDatabases).toEqual(["Hunter"]);
  });
  it("a Test button works with only a Vercel env key", async () => {
    process.env.TAVILY_API_KEY = "tvly-env";
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>).authorization).toBe("Bearer tvly-env");
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", f);
    const r = await testServiceRoute(new Request("http://x", { method: "POST", headers: { "x-app-passcode": "vitest-only-passcode" }, body: JSON.stringify({ service: "Tavily" }) }));
    expect(await r.json()).toMatchObject({ ok: true, passed: true });
  });
  it("research gives a specific, actionable message when nothing is configured", async () => {
    const r = await research(new Request("http://x", { method: "POST", headers: { "x-app-passcode": "vitest-only-passcode", "x-ai-provider": "gemini" }, body: JSON.stringify({ prospect: { mode: "sdr", fullName: "Jo Bloggs", roleCompany: "CTO, Acme" } }) }));
    expect(((await r.json()) as { error: { message: string } }).error.message).toMatch(/GEMINI_API_KEY in Vercel and redeploy/);
  });
});

/* ---------------------------- browser pre-flight ---------------------------- */

const appState = (over: Partial<AppState["settings"]> = {}, env: Partial<Record<string, boolean>> = {}, serverProvider: string | null = null): AppState =>
  ({
    hydrated: true, unlocked: true, passcode: "", mode: "sdr", records: [], queue: { ids: [], state: "idle" }, activeId: null, passcodeNotice: null, publicAccess: false, resumedRun: false, storageFull: false,
    settings: { ...DEFAULT_SETTINGS, demo: false, ...over },
    serverStatus: { hasServerKey: false, serverModel: "", serverProvider, env: { anthropic: false, gemini: false, openai: false, tavily: false, exa: false, brave: false, apollo: false, prospeo: false, hunter: false, lusha: false, companiesHouse: false, ...env } },
  }) as AppState;

describe("client pre-flight uses the server's env flags", () => {
  it("blocks only when neither a browser key nor a server env key exists for the provider", () => {
    expect(aiPreflight(appState({ aiProvider: "gemini" }))).toMatch(/No AI key found for Gemini/);
    expect(aiPreflight(appState({ aiProvider: "gemini" }, { gemini: true }))).toBeNull(); // env only
    expect(aiPreflight(appState({ aiProvider: "gemini", geminiKey: "k" }))).toBeNull(); // browser only
    expect(aiPreflight(appState({ aiProvider: "gemini" }, { anthropic: true }))).not.toBeNull(); // wrong provider
  });
  it("follows the server's AI_PROVIDER when Settings is on Auto", () => {
    const s = appState({ aiProvider: null }, { openai: true }, "openai");
    expect(effectiveProvider(s)).toBe("openai");
    expect(aiConfigured(s)).toBe(true);
  });
  it("names the Vercel environment that answered, so the fix is unambiguous", () => {
    const s = appState({ aiProvider: null });
    s.serverStatus!.deployment = "preview";
    expect(aiPreflight(s)).toMatch(/No AI key found for any AI provider.*for the Preview environment and redeploy/);
    s.serverStatus!.deployment = null;
    expect(aiPreflight(s)).toMatch(/set it in Vercel and redeploy/);
  });
  it("counts env-only databases as configured (so Check databases appears)", () => {
    expect(dbConfigured(appState({}, { apollo: true, lusha: true }))).toEqual(["Apollo", "Lusha"]);
  });
});
