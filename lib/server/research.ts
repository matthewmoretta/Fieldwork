import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { CallerContext, CorporateFootprint, Dossier, ModelOutput, OsintContact, ProspectInput, SdrModelOutput, Source } from "@/lib/schema";
import { COLD_EMAIL_WORD_LIMIT, LINKEDIN_NOTE_CHAR_LIMIT, MAX_PASTE_CHARS } from "@/lib/schema";
import { buildDossier } from "@/lib/research/build";
import {
  collectCitationUrls,
  collectSearchResults,
  concatText,
  countSearches,
  extractOutermostJson,
  parseModelOutput,
  type LooseBlock,
} from "@/lib/research/parse";
import { repairPrompt, systemPrompt, tightenPrompt, userPrompt } from "@/lib/research/prompts";
import { countChars, countWords, truncatePaste } from "@/lib/text";
import { extractHits, redactContacts } from "@/lib/contacts";
import { buildQueries, fitHits, runSearchTrio, searchResultsBlock, type EngineRunner, type EngineStatus, type SearchKeys } from "./search";
import { complete, type LlmConfig } from "./llm";
import { CompaniesHouseError, guessCompany, lookupCorporateFootprint, type ChGet } from "./companiesHouse";
import { FieldworkError, mapAnthropicError, type Deadline } from "./anthropic";

/** Up to ~5 searches per dossier keeps cost and time predictable. */
export const MAX_SEARCHES = 5;
const MAX_CONTINUATIONS = 3;
const RESEARCH_MAX_TOKENS = 4_000;

/**
 * The web search tool. We use the basic `web_search_20250305` version (checked
 * against @anthropic-ai/sdk's type definitions): it works on every model and
 * returns its results as top-level `web_search_tool_result` blocks, which we
 * need for the "every link must come from a real search result" check. The
 * newer 20260209/20260318 versions add dynamic filtering through code
 * execution, which can hide those result blocks from us.
 */
const WEB_SEARCH_TOOL = {
  type: "web_search_20250305",
  name: "web_search",
  max_uses: MAX_SEARCHES,
  user_location: { type: "approximate", country: "GB", timezone: "Europe/London" },
} as const satisfies Anthropic.Messages.WebSearchTool20250305;

function todayUk() {
  return new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/London" });
}

export type ResearchDeps = {
  /** Anthropic path: Claude with its built-in web search tool. */
  client?: Anthropic;
  model: string;
  deadline: Deadline;
  /** v2: optional Companies House getter (present when a CH key is configured). */
  chGet?: ChGet | null;
  /** v3: any other provider (Gemini, Groq, OpenRouter): searches come from the free trio instead. */
  llm?: LlmConfig;
  searchKeys?: SearchKeys;
  searchRunner?: EngineRunner;
  completeFn?: typeof complete;
};

/** One plain text call on whichever provider is in use (repair, tighten, pool research). */
/** The longest a single free-stack dossier call may run, inside the route's 60-second limit. */
export const DOSSIER_CALL_TIMEOUT_MS = 45_000;

async function textCall(deps: ResearchDeps, system: string, user: string, maxTokens: number, json: boolean, capMs = Infinity): Promise<{ text: string; finish: string }> {
  if (deps.client) {
    try {
      const res = await deps.client.messages.create(
        { model: deps.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] },
        { timeout: Math.max(1_000, deps.deadline.remaining()) },
      );
      return { text: concatText(res.content as unknown as LooseBlock[]), finish: String(res.stop_reason) };
    } catch (err) {
      throw mapAnthropicError(err, deps.model);
    }
  }
  if (!deps.llm) throw new FieldworkError("no_api_key", "No AI provider configured.");
  // Gemini 3+: minimal thinking so reasoning doesn't eat the time budget (ignored by other providers and older models).
  return (deps.completeFn ?? complete)(deps.llm, { system, user, maxTokens, json, timeoutMs: Math.max(1_000, Math.min(capMs, deps.deadline.remaining())), thinkingLevel: "minimal" });
}

/** Telethon: only senior alumni get a Companies House check (most alumni are private individuals). */
export function wantsCompaniesHouse(p: ProspectInput, now = new Date()): boolean {
  if (p.mode === "sdr") return true;
  const year = Number(p.gradYear);
  const senior = /\b(director|chief|head|partner|founder|owner|vp|vice president|ceo|cfo|cto|coo|chair|president|principal|managing)\b/i.test(p.roleCompany ?? "");
  return senior || (Number.isFinite(year) && year > 1900 && now.getFullYear() - year >= 15);
}

/** Up to ~6s for Companies House, never more than a fifth of what's left. */
async function fetchCorporate(deps: ResearchDeps, prospect: ProspectInput, notes: string[]): Promise<CorporateFootprint | null> {
  if (!deps.chGet || !wantsCompaniesHouse(prospect)) return null;
  const company = guessCompany(prospect.roleCompany ?? "");
  if (!company) {
    notes.push("Companies House skipped: no company name in Role / company.");
    return null;
  }
  const budget = Math.min(6_000, Math.max(0, deps.deadline.remaining() / 5));
  try {
    const result = await Promise.race([
      lookupCorporateFootprint(deps.chGet, { company, person: prospect.fullName }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new CompaniesHouseError("timeout", "Companies House took too long.")), budget)),
    ]);
    if (!result) notes.push(`No Companies House match for “${company}”.`);
    return result;
  } catch (e) {
    notes.push(e instanceof CompaniesHouseError ? `Companies House: ${e.message}` : "Companies House lookup failed.");
    return null;
  }
}

function timeLeft(deadline: Deadline, needMs: number) {
  const left = deadline.remaining();
  if (left < needMs) {
    throw new FieldworkError(
      "timeout",
      "Ran out of time before the research could finish. Try again, or add a clue to narrow the search.",
    );
  }
  return left;
}

/**
 * Runs the research call, following `pause_turn` stops by sending the
 * assistant turn back unchanged until Claude finishes (or we run out of time).
 */
async function runSearchTurn(deps: ResearchDeps, system: string, user: string) {
  const { model, deadline } = deps;
  const client = deps.client!;
  const messages: Anthropic.Messages.MessageParam[] = [{ role: "user", content: user }];
  const allBlocks: LooseBlock[] = [];
  let stopReason: string | null = null;

  for (let turn = 0; turn <= MAX_CONTINUATIONS; turn++) {
    const timeout = timeLeft(deadline, 5_000);
    let res: Anthropic.Messages.Message;
    try {
      res = await client.messages.create(
        { model, max_tokens: RESEARCH_MAX_TOKENS, system, messages, tools: [WEB_SEARCH_TOOL] },
        { timeout },
      );
    } catch (err) {
      throw mapAnthropicError(err, model);
    }
    allBlocks.push(...(res.content as unknown as LooseBlock[]));
    stopReason = res.stop_reason;
    if (res.stop_reason !== "pause_turn") break;
    // Continue the paused turn: send the assistant content back as-is.
    const last = messages[messages.length - 1];
    if (last && last.role === "assistant" && Array.isArray(last.content)) {
      last.content = [...last.content, ...(res.content as Anthropic.Messages.ContentBlockParam[])];
    } else {
      messages.push({ role: "assistant", content: res.content as Anthropic.Messages.ContentBlockParam[] });
    }
  }

  if (stopReason === "refusal") {
    throw new FieldworkError("refusal", "The model declined this request. Check the details you entered and try again.");
  }
  return { blocks: allBlocks, stopReason };
}

/** One cheap call with no tools: convert messy text into the schema. */
async function repairJson(deps: ResearchDeps, mode: ProspectInput["mode"], raw: string): Promise<ModelOutput | null> {
  if (deps.deadline.remaining() < 8_000) return null;
  const p = repairPrompt(mode, raw);
  try {
    const res = await textCall(deps, p.system, p.user, RESEARCH_MAX_TOKENS, true);
    const parsed = parseModelOutput(res.text, mode);
    return parsed.ok ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * If the cold email is over the word limit (or the LinkedIn note over the
 * character limit), ask once for a tighter version. Counting happens in code.
 */
async function tightenSdr(deps: ResearchDeps, out: SdrModelOutput): Promise<{ out: SdrModelOutput; regenerated: boolean }> {
  const emailOver = countWords(out.scripts.coldEmail) > COLD_EMAIL_WORD_LIMIT;
  const noteOver = countChars(out.scripts.linkedinNote) > LINKEDIN_NOTE_CHAR_LIMIT;
  if (!emailOver && !noteOver) return { out, regenerated: false };
  if (deps.deadline.remaining() < 6_000) return { out, regenerated: false };
  const p = tightenPrompt(out.scripts.coldEmail, out.scripts.linkedinNote);
  try {
    const res = await textCall(deps, p.system, p.user, 600, true);
    const json = extractOutermostJson(res.text) as
      | { coldEmail?: unknown; linkedinNote?: unknown }
      | undefined;
    const next = { ...out.scripts };
    if (emailOver && typeof json?.coldEmail === "string" && json.coldEmail.trim()) next.coldEmail = json.coldEmail.trim();
    if (noteOver && typeof json?.linkedinNote === "string" && json.linkedinNote.trim()) next.linkedinNote = json.linkedinNote.trim();
    const changed = next.coldEmail !== out.scripts.coldEmail || next.linkedinNote !== out.scripts.linkedinNote;
    return { out: { ...out, scripts: next }, regenerated: changed };
  } catch {
    return { out, regenerated: false };
  }
}

export async function researchProspect(deps: ResearchDeps, prospect: ProspectInput, context?: CallerContext): Promise<Dossier> {
  const { text: pasted, truncated } = truncatePaste(prospect.pastedNotes ?? "", MAX_PASTE_CHARS);
  const notes: string[] = [];

  let text: string;
  let sources: Source[];
  let citationUrls: string[] = [];
  let searchCount: number;
  let corporate: CorporateFootprint | null;
  let engines: EngineStatus[] = [];
  let osintContacts: OsintContact[] = [];

  if (deps.client) {
    // Anthropic: Claude runs its own web searches (unchanged v1/v2 path).
    const system = systemPrompt(prospect.mode, todayUk());
    corporate = await fetchCorporate(deps, prospect, notes);
    // Phones and emails from extension dumps never go to the model: research doesn't need them.
    const user = userPrompt(prospect, redactContacts(pasted), context, corporate);
    const turn = await runSearchTurn(deps, system, user);
    text = concatText(turn.blocks);
    const collected = collectSearchResults(turn.blocks);
    sources = collected.sources;
    citationUrls = collectCitationUrls(turn.blocks);
    searchCount = countSearches(turn.blocks);
    if (collected.errors.length) notes.push(`Some searches failed (${[...new Set(collected.errors)].join(", ")}); the dossier leans more on your pasted notes.`);
    if (turn.stopReason === "max_tokens") notes.push("The response hit its length limit and was repaired.");
    if (turn.stopReason === "pause_turn") notes.push("The search turn was still running when time ran short.");
  } else {
    // Free stack: Companies House and the search trio in parallel, then one AI call over the pooled results.
    const keys = deps.searchKeys ?? {};
    const queries = buildQueries(prospect, { hasCompaniesHouseKey: Boolean(deps.chGet) });
    const searchBudget = Math.min(9_000, Math.max(2_000, deps.deadline.remaining() / 4));
    const [corp, search] = await Promise.allSettled([
      fetchCorporate(deps, prospect, notes),
      Object.keys(keys).length ? runSearchTrio(queries, keys, searchBudget, deps.searchRunner) : Promise.resolve({ hits: [], engines: [] as EngineStatus[], searchesRun: 0 }),
    ]);
    corporate = corp.status === "fulfilled" ? corp.value : null;
    const pool = search.status === "fulfilled" ? search.value : { hits: [], engines: [] as EngineStatus[], searchesRun: 0 };
    engines = pool.engines;
    if (!Object.keys(keys).length) notes.push("No web search keys set (Tavily, Exa or Brave), so this dossier uses only your notes and Companies House. Add a free key in Settings for public research.");
    for (const e of pool.engines) if (e.status === "error") notes.push(`${e.engine} search failed: ${e.message}.`);
    osintContacts = pool.hits.flatMap((h) =>
      extractHits({ text: h.snippet }).map((c) => ({ type: c.type, value: c.value, display: c.display, url: h.url, title: h.title, engines: h.engines })),
    );
    const system = systemPrompt(prospect.mode, todayUk(), "pool");
    // Only the best-ranked results that fit ~12,000 characters go to the model, and only those count as sources.
    const shown = fitHits(pool.hits.map((h) => ({ ...h, snippet: redactContacts(h.snippet) })));
    const user = `${userPrompt(prospect, redactContacts(pasted), context, corporate)}\n\n${searchResultsBlock(shown)}`;
    timeLeft(deps.deadline, 6_000);
    const res = await textCall(deps, system, user, RESEARCH_MAX_TOKENS, true, DOSSIER_CALL_TIMEOUT_MS);
    if (res.finish === "refusal") throw new FieldworkError("refusal", "The AI declined this request. Check the details you entered and try again.");
    if (res.finish === "length") notes.push("The response hit its length limit and was repaired.");
    text = res.text;
    sources = shown.map((h) => ({ url: h.url, title: h.title, pageAge: h.date }));
    searchCount = pool.searchesRun;
  }

  let parsed = parseModelOutput(text, prospect.mode);
  let repaired = false;
  if (!parsed.ok) {
    const fixed = await repairJson(deps, prospect.mode, text);
    if (!fixed) {
      throw new FieldworkError(
        "parse_failed",
        `The research came back in a shape Fieldwork couldn't read, and the automatic repair didn't fix it (${parsed.detail}). Try again.`,
      );
    }
    parsed = { ok: true, data: fixed };
    repaired = true;
  }

  let output = parsed.data;
  let emailRegenerated = false;
  if (prospect.mode === "sdr" && "coldEmail" in output.scripts) {
    const t = await tightenSdr(deps, output as SdrModelOutput);
    output = t.out;
    emailRegenerated = t.regenerated;
  }

  return buildDossier(output, {
    mode: prospect.mode,
    model: deps.llm ? `${deps.llm.provider}:${deps.model}` : deps.model,
    searchSources: sources,
    citationUrls,
    pastedText: [pasted, prospect.linkedinUrl ?? ""].join("\n"),
    searchCount,
    engines,
    osintContacts,
    truncatedInput: truncated,
    repaired,
    emailRegenerated,
    notes,
    corporate,
  });
}
