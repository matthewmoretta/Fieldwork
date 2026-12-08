import type { Mode, ModelOutput, Source } from "@/lib/schema";
import { modelOutputSchemaFor } from "@/lib/schema";

/**
 * Pure parsing of Anthropic Messages API responses that used the server-side
 * web search tool. A response mixes several block types:
 *   server_tool_use         – the search Claude decided to run
 *   web_search_tool_result  – the results (url, title, page_age, encrypted content)
 *   text                    – Claude's prose; citations split it into MANY blocks
 * so we always concatenate every text block, never just the last one.
 *
 * Kept free of SDK imports so it can be tested with recorded JSON fixtures.
 */

export type LooseBlock = { type: string; [k: string]: unknown };

export function concatText(blocks: LooseBlock[]): string {
  return blocks
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string)
    .join("");
}

export function countSearches(blocks: LooseBlock[]): number {
  return blocks.filter((b) => b.type === "server_tool_use" && b.name === "web_search").length;
}

/** Every result the search tool actually returned. These are the only URLs we trust from the web. */
export function collectSearchResults(blocks: LooseBlock[]): { sources: Source[]; errors: string[] } {
  const sources: Source[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const b of blocks) {
    if (b.type !== "web_search_tool_result") continue;
    const content = b.content as unknown;
    if (Array.isArray(content)) {
      for (const r of content as LooseBlock[]) {
        if (r.type !== "web_search_result" || typeof r.url !== "string") continue;
        if (seen.has(r.url)) continue;
        seen.add(r.url);
        sources.push({
          url: r.url,
          title: typeof r.title === "string" ? r.title : null,
          pageAge: typeof r.page_age === "string" ? r.page_age : null,
        });
      }
    } else if (content && typeof content === "object" && "error_code" in content) {
      errors.push(String((content as { error_code: unknown }).error_code));
    }
  }
  return { sources, errors };
}

/** URLs Claude cited inline. They come from search results too, so they're trusted. */
export function collectCitationUrls(blocks: LooseBlock[]): string[] {
  const urls: string[] = [];
  for (const b of blocks) {
    if (b.type !== "text" || !Array.isArray(b.citations)) continue;
    for (const c of b.citations as LooseBlock[]) {
      if (c.type === "web_search_result_location" && typeof c.url === "string") urls.push(c.url);
    }
  }
  return urls;
}

/** Removes ```json fences (anywhere) so the JSON inside can be found. */
export function stripCodeFences(text: string): string {
  return text.replace(/```(?:json|JSON)?\s*\n?/g, "").replace(/```/g, "");
}

/**
 * Finds the matching closing brace for the "{" at `start`, respecting strings
 * and escapes. Returns the index of the "}" or -1.
 */
function matchBrace(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Removes // line comments and trailing commas outside of strings: a common way model JSON goes slightly wrong. */
export function relaxJson(text: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, "$1");
}

/**
 * Extracts the outermost JSON object from free text. When there are several
 * candidate objects (e.g. narration with braces before the real answer), the
 * longest one that parses wins.
 */
export function extractOutermostJson(text: string): unknown | undefined {
  const cleaned = stripCodeFences(text);
  let best: { len: number; value: unknown } | undefined;
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] !== "{") continue;
    const end = matchBrace(cleaned, i);
    if (end === -1) continue;
    const candidate = cleaned.slice(i, end + 1);
    if (best && candidate.length <= best.len) {
      continue;
    }
    for (const attempt of [candidate, relaxJson(candidate)]) {
      try {
        const value = JSON.parse(attempt);
        if (value && typeof value === "object" && !Array.isArray(value)) {
          best = { len: candidate.length, value };
          break;
        }
      } catch {
        /* try the next candidate */
      }
    }
    // An outermost object that parsed contains every object inside it, so skip past it.
    if (best && best.len === candidate.length) i = end;
  }
  return best?.value;
}

export type ParseResult =
  | { ok: true; data: ModelOutput }
  | { ok: false; reason: "no_json" | "invalid_schema"; detail: string };

export function parseModelOutput(text: string, mode: Mode): ParseResult {
  const json = extractOutermostJson(text);
  if (json === undefined) return { ok: false, reason: "no_json", detail: "No JSON object found in the response." };
  const parsed = modelOutputSchemaFor(mode).safeParse(json);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    return { ok: false, reason: "invalid_schema", detail };
  }
  return { ok: true, data: parsed.data };
}
