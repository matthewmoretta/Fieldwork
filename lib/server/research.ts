import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { CallerContext, CorporateFootprint, Dossier, ModelOutput, ProspectInput, SdrModelOutput } from "@/lib/schema";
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
import { redactContacts } from "@/lib/contacts";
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
  client: Anthropic;
  model: string;
  deadline: Deadline;
  /** v2: optional Companies House getter (present when a CH key is configured). */
  chGet?: ChGet | null;
};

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
  const { client, model, deadline } = deps;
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
  const { client, model, deadline } = deps;
  if (deadline.remaining() < 8_000) return null;
  const p = repairPrompt(mode, raw);
  try {
    const res = await client.messages.create(
      { model, max_tokens: RESEARCH_MAX_TOKENS, system: p.system, messages: [{ role: "user", content: p.user }] },
      { timeout: deadline.remaining() },
    );
    const parsed = parseModelOutput(concatText(res.content as unknown as LooseBlock[]), mode);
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
  const { client, model, deadline } = deps;
  if (deadline.remaining() < 6_000) return { out, regenerated: false };
  const p = tightenPrompt(out.scripts.coldEmail, out.scripts.linkedinNote);
  try {
    const res = await client.messages.create(
      { model, max_tokens: 600, system: p.system, messages: [{ role: "user", content: p.user }] },
      { timeout: deadline.remaining() },
    );
    const json = extractOutermostJson(concatText(res.content as unknown as LooseBlock[])) as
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
  const system = systemPrompt(prospect.mode, todayUk());
  const notes: string[] = [];
  const corporate = await fetchCorporate(deps, prospect, notes);
  // Phones and emails from extension dumps never go to the model: research doesn't need them.
  const user = userPrompt(prospect, redactContacts(pasted), context, corporate);

  const { blocks, stopReason } = await runSearchTurn(deps, system, user);
  const text = concatText(blocks);
  const { sources, errors } = collectSearchResults(blocks);
  if (errors.length) notes.push(`Some searches failed (${[...new Set(errors)].join(", ")}); the dossier leans more on your pasted notes.`);
  if (stopReason === "max_tokens") notes.push("The response hit its length limit and was repaired.");
  if (stopReason === "pause_turn") notes.push("The search turn was still running when time ran short.");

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
    model: deps.model,
    searchSources: sources,
    citationUrls: collectCitationUrls(blocks),
    pastedText: [pasted, prospect.linkedinUrl ?? ""].join("\n"),
    searchCount: countSearches(blocks),
    truncatedInput: truncated,
    repaired,
    emailRegenerated,
    notes,
    corporate,
  });
}
