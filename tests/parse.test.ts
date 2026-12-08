import { describe, expect, it } from "vitest";
import endTurn from "./fixtures/research-sdr-end-turn.json";
import malformed from "./fixtures/research-malformed.json";
import {
  collectCitationUrls,
  collectSearchResults,
  concatText,
  countSearches,
  extractOutermostJson,
  parseModelOutput,
  relaxJson,
  stripCodeFences,
  type LooseBlock,
} from "@/lib/research/parse";

const blocks = endTurn.content as unknown as LooseBlock[];

describe("response parsing (recorded web-search response)", () => {
  it("concatenates every text block, not just the last", () => {
    const text = concatText(blocks);
    expect(text).toContain("I'll search for Priya");
    expect(text).toContain('"name": "Priya Natarajan-Hale"');
    expect(text).toContain('"objections"');
  });

  it("counts searches and collects real results", () => {
    expect(countSearches(blocks)).toBe(2);
    const { sources, errors } = collectSearchResults(blocks);
    expect(errors).toEqual([]);
    expect(sources.map((s) => s.url)).toEqual([
      "https://halden-analytics.example/blog/series-b",
      "https://manchester-tech-weekly.example/halden-outage",
      "https://northdevops.example/2026/talks/on-call-without-burnout",
    ]);
    expect(sources[0]!.pageAge).toBe("September 17, 2026");
  });

  it("collects citation URLs", () => {
    expect(collectCitationUrls(blocks)).toEqual(["https://halden-analytics.example/blog/series-b"]);
  });

  it("parses and validates the split JSON with zod", () => {
    const r = parseModelOutput(concatText(blocks), "sdr");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.hooks).toHaveLength(3);
      expect(r.data.objections).toHaveLength(4);
    }
  });

  it("fails validation against the wrong mode's schema", () => {
    const r = parseModelOutput(concatText(blocks), "telethon");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("invalid_schema");
  });

  it("reports malformed responses so a repair call can run", () => {
    const r = parseModelOutput(concatText(malformed.content as unknown as LooseBlock[]), "sdr");
    expect(r.ok).toBe(false);
  });

  it("records search errors", () => {
    const { errors } = collectSearchResults([
      { type: "web_search_tool_result", tool_use_id: "x", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } },
    ]);
    expect(errors).toEqual(["max_uses_exceeded"]);
  });
});

describe("JSON extraction", () => {
  it("strips code fences", () => {
    expect(stripCodeFences('```json\n{"a":1}\n```')).toBe('{"a":1}\n');
  });
  it("finds the outermost object among braces in prose", () => {
    const v = extractOutermostJson('I used {curly} words. {"a": {"b": "}"}, "c": [1,2]} trailing { junk');
    expect(v).toEqual({ a: { b: "}" }, c: [1, 2] });
  });
  it("tolerates comments and trailing commas but keeps URLs intact", () => {
    expect(JSON.parse(relaxJson('{"u": "https://x.example/a", // note\n "b": [1,],}'))).toEqual({ u: "https://x.example/a", b: [1] });
  });
  it("returns undefined when there is no JSON", () => {
    expect(extractOutermostJson("no json here")).toBeUndefined();
  });
});
