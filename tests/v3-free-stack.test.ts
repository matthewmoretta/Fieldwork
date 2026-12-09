import { afterEach, describe, expect, it, vi } from "vitest";
import endTurn from "./fixtures/research-sdr-end-turn.json";
import { buildQueries, normaliseBrave, normaliseExa, normaliseTavily, routeQueries, runSearchTrio, searchResultsBlock, type Engine } from "@/lib/server/search";
import { complete, resolveLlm, safeBaseUrl, testLlm } from "@/lib/server/llm";
import { researchProspect } from "@/lib/server/research";
import { createDeadline } from "@/lib/server/anthropic";
import { ProspectInputSchema } from "@/lib/schema";
import { concatText, extractOutermostJson, type LooseBlock } from "@/lib/research/parse";

const sdr = ProspectInputSchema.parse({ mode: "sdr", fullName: "Priya Natarajan-Hale", roleCompany: "VP Engineering, Halden Analytics", clue: "Manchester" });

describe("search query plan", () => {
  it("anchors every query and follows the footprint plan for SDRs", () => {
    const qs = buildQueries(sdr, { hasCompaniesHouseKey: false, year: 2026 });
    expect(qs.map((q) => q.purpose)).toEqual(["identity", "podcasts", "writing", "catalysts", "companies-house"]);
    for (const q of qs.filter((x) => x.text.includes("Priya"))) expect(q.text).toContain('"Halden Analytics"');
    expect(qs.at(-1)!.text).toBe('site:find-and-update.company-information.service.gov.uk "Halden Analytics"');
    expect(buildQueries(sdr, { hasCompaniesHouseKey: true }).map((q) => q.purpose)).not.toContain("companies-house");
  });
  it("keeps telethon light", () => {
    const t = ProspectInputSchema.parse({ mode: "telethon", fullName: "Isla Brennan", roleCompany: "Analyst, Larchmere", university: "University of Ashworth" });
    expect(buildQueries(t, { hasCompaniesHouseKey: false }).map((q) => q.purpose)).toEqual(["identity"]);
  });
  it("routes queries to preferred engines, falling back to whatever is configured", () => {
    const qs = buildQueries(sdr, { hasCompaniesHouseKey: true });
    expect(routeQueries(qs, { Exa: "e" }).every((p) => p.engine === "Exa")).toBe(true);
    const all = routeQueries(qs, { Exa: "e", Tavily: "t", Brave: "b" });
    expect(all.filter((p) => p.query.purpose === "podcasts").map((p) => p.engine)).toEqual(["Exa", "Tavily"]);
    expect(routeQueries(qs, {})).toEqual([]);
  });
});

describe("search normalisers", () => {
  it("reads Tavily, Exa and Brave shapes", () => {
    expect(normaliseTavily({ results: [{ title: "T", url: "https://a.example", content: "snip", published_date: "2026-09-17" }] })[0]).toEqual({ url: "https://a.example", title: "T", snippet: "snip", date: "2026-09-17" });
    expect(normaliseExa({ results: [{ title: "E", url: "https://b.example", publishedDate: "2026-08-14", highlights: ["one", "two"] }] })[0]!.snippet).toBe("one … two");
    expect(normaliseBrave({ web: { results: [{ title: "B", url: "https://c.example", description: "a <strong>bold</strong> claim", page_age: "2026-05-21" }] } })[0]).toMatchObject({ snippet: "a bold claim", date: "2026-05-21" });
    expect(normaliseBrave({})).toEqual([]);
  });
});

describe("parallel trio", () => {
  it("dedupes URLs across engines, tags every engine, and survives a failed engine", async () => {
    const qs = buildQueries(sdr, { hasCompaniesHouseKey: true });
    const runner = vi.fn(async (engine: Engine) => {
      if (engine === "Brave") throw new Error("rate limit or monthly quota reached");
      if (engine === "Tavily") return [{ url: "https://www.halden-analytics.example/blog/series-b/", title: "Series B", snippet: "Halden raised £28m. Call 0161 496 0000", date: "2026-09-17" }];
      return [{ url: "https://halden-analytics.example/blog/series-b", title: "Series B (Exa)", snippet: "short", date: null }, { url: "https://pagerdiaries.example/41", title: "Ep 41", snippet: "podcast", date: "2026-08-14" }];
    });
    const r = await runSearchTrio(qs, { Tavily: "t", Exa: "e", Brave: "b" }, 1000, runner);
    const series = r.hits.find((h) => h.title.startsWith("Series B"))!;
    expect(series.engines.sort()).toEqual(["Exa", "Tavily"]);
    expect(r.hits).toHaveLength(2);
    expect(r.engines.find((e) => e.engine === "Brave")).toMatchObject({ status: "error", message: "rate limit or monthly quota reached" });
    expect(searchResultsBlock(r.hits)).toContain("Found by: ");
  });
});

/* ---------------------------------- LLMs ---------------------------------- */

afterEach(() => vi.unstubAllGlobals());
const mockFetch = (handler: (url: string, init: RequestInit) => Response) => {
  const f = vi.fn(async (url: string, init: RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", f);
  return f;
};

describe("AI providers", () => {
  it("Gemini: REST generateContent with x-goog-api-key, JSON mode, thoughts skipped", async () => {
    const f = mockFetch(() => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "thinking…", thought: true }, { text: '{"ok":1}' }] }, finishReason: "STOP" }] })));
    const r = await complete({ provider: "gemini", apiKey: "AIzaTEST", model: "gemini-2.5-flash" }, { system: "s", user: "u", maxTokens: 100, json: true, timeoutMs: 1000 });
    expect(r).toEqual({ text: '{"ok":1}', finish: "stop" });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("AIzaTEST");
    expect(JSON.parse(init.body as string).generationConfig.responseMimeType).toBe("application/json");
  });

  it("Gemini: clear errors for a bad key, an unknown model and the free-tier limit", async () => {
    const cfg = { provider: "gemini" as const, apiKey: "k", model: "gemini-nope" };
    mockFetch(() => new Response('{"error":{"status":"INVALID_ARGUMENT","message":"API key not valid. API_KEY_INVALID"}}', { status: 400 }));
    await expect(testLlm(cfg)).rejects.toMatchObject({ code: "invalid_key" });
    mockFetch(() => new Response('{"error":{"message":"models/gemini-nope is not found"}}', { status: 404 }));
    await expect(testLlm(cfg)).rejects.toMatchObject({ code: "model_not_found" });
    mockFetch(() => new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 }));
    await expect(testLlm(cfg)).rejects.toMatchObject({ code: "anthropic_rate_limited" });
  });

  it("OpenAI-compatible (Groq): bearer auth, JSON mode, retries without it if unsupported", async () => {
    let n = 0;
    const f = mockFetch((_url, init) => {
      n++;
      const body = JSON.parse(init.body as string);
      if (body.response_format) return new Response('{"error":{"message":"response_format json_object is not supported by this model"}}', { status: 400 });
      return new Response(JSON.stringify({ choices: [{ message: { content: "OK" }, finish_reason: "stop" }] }));
    });
    const r = await complete({ provider: "openai", apiKey: "gsk_x", model: "llama-3.3-70b-versatile", baseUrl: "https://api.groq.com/openai/v1" }, { system: "s", user: "u", maxTokens: 10, json: true, timeoutMs: 1000 });
    expect(r.text).toBe("OK");
    expect(n).toBe(2);
    expect(f.mock.calls[0]![0]).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((f.mock.calls[0]![1].headers as Record<string, string>).authorization).toBe("Bearer gsk_x");
  });

  it("refuses unsafe base URLs (no SSRF into the host network)", () => {
    expect(safeBaseUrl("https://openrouter.ai/api/v1/")).toBe("https://openrouter.ai/api/v1");
    for (const bad of ["http://api.groq.com/openai/v1", "https://localhost:8080/v1", "https://127.0.0.1/v1", "https://10.0.0.5/v1", "https://192.168.1.2", "https://169.254.169.254/latest", "https://metadata.google.internal", "https://[::1]/"]) expect(safeBaseUrl(bad), bad).toBeNull();
  });

  it("picks the provider the browser selected, else the first with a key", () => {
    const req = (h: Record<string, string>) => new Request("http://x", { headers: h });
    expect(resolveLlm(req({ "x-ai-provider": "gemini", "x-gemini-key": "g" }))).toMatchObject({ provider: "gemini", model: "gemini-3.5-flash-lite" });
    expect(resolveLlm(req({ "x-ai-provider": "openai", "x-openai-key": "o", "x-openai-base": "https://openrouter.ai/api/v1", "x-openai-model": "meta-llama/llama-3.3-70b-instruct:free" }))).toMatchObject({ provider: "openai", baseUrl: "https://openrouter.ai/api/v1" });
    expect(resolveLlm(req({ "x-ai-provider": "gemini" }))).toBeNull();
    expect(resolveLlm(req({ "x-openai-key": "o", "x-openai-base": "http://insecure.example" }))).toBeNull();
  });
});

/* ---------------------------- free research path --------------------------- */

describe("research on the free stack (Gemini + search trio)", () => {
  const modelJson = JSON.stringify(extractOutermostJson(concatText(endTurn.content as unknown as LooseBlock[])));
  const runner = async (engine: Engine) =>
    engine === "Tavily"
      ? [{ url: "https://halden-analytics.example/blog/series-b", title: "Series B", snippet: "Halden raised £28m. Press: press@halden-analytics.example", date: "2026-09-17" }]
      : [{ url: "https://northdevops.example/2026/talks/on-call-without-burnout", title: "Talk", snippet: "Priya on on-call", date: "2026-05-21" }];

  it("runs the trio, gives the pool to the model, and verifies links against it", async () => {
    const completeFn = vi.fn(async () => ({ text: modelJson, finish: "stop" as const }));
    const d = await researchProspect(
      { llm: { provider: "gemini", apiKey: "k", model: "gemini-2.5-flash" }, model: "gemini-2.5-flash", deadline: createDeadline(), searchKeys: { Tavily: "t", Exa: "e" }, searchRunner: runner, completeFn },
      sdr,
    );
    const args = (completeFn.mock.calls[0] as unknown[])[1] as { system: string; user: string };
    expect(args.system).toContain("You do not have a search tool");
    expect(args.user).toContain("<search_results>");
    expect(args.user).not.toContain("press@halden-analytics.example"); // contacts redacted from snippets
    expect(d.meta.model).toBe("gemini:gemini-2.5-flash");
    expect(d.hooks[0]!.sourceVerified).toBe(true); // in the pool
    expect(d.hooks[2]!.sourceUrl).toBeNull(); // invented link dropped
    expect(d.meta.engines.find((e) => e.engine === "Tavily")!.status).toBe("ok");
    expect(d.osintContacts).toEqual([expect.objectContaining({ type: "email", value: "press@halden-analytics.example", engines: ["Tavily"] })]);
  });

  it("still works with no search keys at all, and says so", async () => {
    const completeFn = vi.fn(async () => ({ text: modelJson, finish: "stop" as const }));
    const d = await researchProspect({ llm: { provider: "openai", apiKey: "k", model: "m", baseUrl: "https://api.groq.com/openai/v1" }, model: "m", deadline: createDeadline(), completeFn }, sdr);
    expect(d.meta.notes.join(" ")).toMatch(/No web search keys set/);
    expect(d.hooks.every((h) => !h.sourceUrl)).toBe(true);
  });
});
