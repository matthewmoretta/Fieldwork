import { afterEach, describe, expect, it, vi } from "vitest";
import endTurn from "./fixtures/research-sdr-end-turn.json";
import { complete, DEFAULT_MODELS, isGemini3Plus } from "@/lib/server/llm";
import { fitHits, searchResultsBlock, SEARCH_CONTEXT_CHARS, type Engine, type SearchHit } from "@/lib/server/search";
import { DOSSIER_CALL_TIMEOUT_MS, researchProspect } from "@/lib/server/research";
import { createDeadline } from "@/lib/server/anthropic";
import { ProspectInputSchema } from "@/lib/schema";
import { concatText, extractOutermostJson, type LooseBlock } from "@/lib/research/parse";

afterEach(() => vi.unstubAllGlobals());
const ok = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":1}' }] }, finishReason: "STOP" }] }));
const bodyOf = (f: ReturnType<typeof vi.fn>, i = 0) => JSON.parse((f.mock.calls[i]![1] as RequestInit).body as string) as { generationConfig: Record<string, unknown> };
const opts = { system: "s", user: "u", maxTokens: 100, json: true, timeoutMs: 5_000 };

describe("Gemini speed settings", () => {
  it("defaults to gemini-3.5-flash-lite", () => {
    expect(DEFAULT_MODELS.gemini).toBe("gemini-3.5-flash-lite");
  });

  it("recognises Gemini 3 and later, and leaves 2.x and aliases alone", () => {
    for (const m of ["gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.1-pro-preview", "models/gemini-4-flash"]) expect(isGemini3Plus(m)).toBe(true);
    for (const m of ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-flash-latest", "llama-3.3-70b"]) expect(isGemini3Plus(m)).toBe(false);
  });

  it("Gemini 3+: minimal thinking and no explicit temperature", async () => {
    const f = vi.fn(async () => ok());
    vi.stubGlobal("fetch", f);
    await complete({ provider: "gemini", apiKey: "k", model: "gemini-3.5-flash-lite" }, { ...opts, thinkingLevel: "minimal", temperature: 0 });
    const g = bodyOf(f).generationConfig;
    expect(g.thinkingConfig).toEqual({ thinkingLevel: "minimal" });
    expect(g).not.toHaveProperty("temperature");
  });

  it("Gemini 2.5: no thinkingLevel (not supported there), temperature kept", async () => {
    const f = vi.fn(async () => ok());
    vi.stubGlobal("fetch", f);
    await complete({ provider: "gemini", apiKey: "k", model: "gemini-2.5-flash" }, { ...opts, thinkingLevel: "minimal" });
    const g = bodyOf(f).generationConfig;
    expect(g).not.toHaveProperty("thinkingConfig");
    expect(g.temperature).toBe(0.4);
  });

  it("retries once at low when a model rejects minimal (e.g. 3.1 Pro)", async () => {
    let n = 0;
    const f = vi.fn(async () => (n++ === 0 ? new Response('{"error":{"message":"Thinking level MINIMAL is not supported for this model."}}', { status: 400 }) : ok()));
    vi.stubGlobal("fetch", f);
    const r = await complete({ provider: "gemini", apiKey: "k", model: "gemini-3.1-pro-preview" }, { ...opts, thinkingLevel: "minimal" });
    expect(r.text).toBe('{"ok":1}');
    expect(f).toHaveBeenCalledTimes(2);
    expect(bodyOf(f, 1).generationConfig.thinkingConfig).toEqual({ thinkingLevel: "low" });
  });

  it("does not retry other 400s", async () => {
    const f = vi.fn(async () => new Response('{"error":{"message":"Invalid JSON payload"}}', { status: 400 }));
    vi.stubGlobal("fetch", f);
    await expect(complete({ provider: "gemini", apiKey: "k", model: "gemini-3.5-flash-lite" }, { ...opts, thinkingLevel: "minimal" })).rejects.toMatchObject({ code: "upstream_error" });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("search context cap", () => {
  const hit = (i: number): SearchHit => ({ url: `https://example.com/apple/${i}`, title: `Apple result ${i}`, snippet: "Apple news ".repeat(60), date: null, engines: ["Tavily"], queries: ["identity"] });

  it("keeps the best-ranked hits that fit ~12,000 characters, in order", () => {
    const hits = Array.from({ length: 24 }, (_, i) => hit(i));
    const kept = fitHits(hits);
    expect(kept.length).toBeGreaterThan(5);
    expect(kept.length).toBeLessThan(24);
    expect(kept).toEqual(hits.slice(0, kept.length));
    expect(searchResultsBlock(kept).length).toBeLessThan(SEARCH_CONTEXT_CHARS + 400); // + the fixed header
  });

  it("a big-company lookup sends a capped prompt, a 45-second call and minimal thinking", async () => {
    const modelJson = JSON.stringify(extractOutermostJson(concatText(endTurn.content as unknown as LooseBlock[])));
    const completeFn = vi.fn(async () => ({ text: modelJson, finish: "stop" as const }));
    const runner = async (engine: Engine, _k: string, q: string) =>
      Array.from({ length: 5 }, (_, i) => ({ url: `https://${engine.toLowerCase()}.example/${encodeURIComponent(q).slice(0, 20)}/${i}`, title: `Apple ${i}`, snippet: "Apple quarterly results and product news. ".repeat(20), date: null }));
    const prospect = ProspectInputSchema.parse({ mode: "sdr", fullName: "Jane Doe", roleCompany: "Director, Apple" });
    const d = await researchProspect(
      { llm: { provider: "gemini", apiKey: "k", model: "gemini-3.5-flash-lite" }, model: "gemini-3.5-flash-lite", deadline: createDeadline(), searchKeys: { Tavily: "t", Exa: "e", Brave: "b" }, searchRunner: runner, completeFn },
      prospect,
    );
    const args = (completeFn.mock.calls[0] as unknown[])[1] as { user: string; timeoutMs: number; thinkingLevel: string };
    const block = args.user.slice(args.user.indexOf("<search_results>"));
    expect(block.length).toBeLessThan(SEARCH_CONTEXT_CHARS + 400);
    expect(args.timeoutMs).toBeLessThanOrEqual(DOSSIER_CALL_TIMEOUT_MS);
    expect(DOSSIER_CALL_TIMEOUT_MS).toBe(45_000);
    expect(args.thinkingLevel).toBe("minimal");
    expect(d.meta.model).toBe("gemini:gemini-3.5-flash-lite");
  });
});
