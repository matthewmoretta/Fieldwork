import type { BannedHit, CorporateFootprint, OsintContact, Dossier, DossierFootprintItem, DossierHook, Mode, ModelOutput, Source } from "@/lib/schema";
import { extractUrls, isStale, normaliseUrl, parseLooseDate, scanFields } from "@/lib/text";

/**
 * Turns validated model output into the dossier the UI shows, applying the
 * server-side safety checks that don't depend on the model behaving:
 *   1. every source link must appear in the real search results or the paste,
 *      otherwise the link is dropped and the fact downgraded to an inference;
 *   2. hooks get a source date (from the search result's page_age if we have
 *      it) and a stale flag if older than 12 months;
 *   3. every script, hook and pivot is scanned for banned phrases.
 */

export type BuildContext = {
  mode: Mode;
  model: string;
  searchSources: Source[];
  citationUrls: string[];
  pastedText: string;
  searchCount: number;
  truncatedInput: { originalChars: number; keptChars: number } | null;
  repaired: boolean;
  emailRegenerated: boolean;
  demo?: boolean;
  notes?: string[];
  now?: Date;
  /** v2: facts already fetched from the Companies House API (trusted; its links are allowed). */
  corporate?: CorporateFootprint | null;
  /** v3 */
  engines?: Dossier["meta"]["engines"];
  osintContacts?: OsintContact[];
};

export const PASTED_NOTES_SOURCE = "pasted-notes";

export function buildDossier(output: ModelOutput, ctx: BuildContext): Dossier {
  const now = ctx.now ?? new Date();

  const allowed = new Map<string, Source>();
  for (const s of ctx.searchSources) {
    const key = normaliseUrl(s.url);
    if (key) allowed.set(key, s);
  }
  for (const u of ctx.citationUrls) {
    const key = normaliseUrl(u);
    if (key && !allowed.has(key)) allowed.set(key, { url: u, title: null, pageAge: null });
  }
  const pasted = new Set(extractUrls(ctx.pastedText).map(normaliseUrl).filter(Boolean) as string[]);
  // Links we fetched ourselves from the Companies House API are real, so the model may cite them.
  const apiUrls = [ctx.corporate?.company?.url, ctx.corporate?.officer?.url, ...(ctx.corporate?.signals ?? []).map((s) => s.url)];
  for (const u of apiUrls) {
    const key = u ? normaliseUrl(u) : null;
    if (key && !allowed.has(key)) allowed.set(key, { url: u!, title: "Companies House", pageAge: null });
  }

  const lookup = (url: string | null): { verified: boolean; source?: Source } => {
    if (!url) return { verified: false };
    const key = normaliseUrl(url);
    if (!key) return { verified: false };
    const hit = allowed.get(key);
    if (hit) return { verified: true, source: hit };
    if (pasted.has(key)) return { verified: true };
    return { verified: false };
  };

  // Facts: keep only those whose link checks out. Facts sourced from the paste itself are fine.
  const verifiedFacts: Dossier["verifiedFacts"] = [];
  const inferences = [...output.inferences];
  let downgradedFacts = 0;
  for (const f of output.verifiedFacts) {
    if (f.sourceUrl === PASTED_NOTES_SOURCE && ctx.pastedText.trim()) {
      verifiedFacts.push(f);
      continue;
    }
    const check = lookup(f.sourceUrl);
    if (check.verified) {
      verifiedFacts.push({ ...f, sourceDate: f.sourceDate ?? check.source?.pageAge ?? null });
    } else {
      downgradedFacts++;
      inferences.push({
        inference: f.fact,
        basis: "Downgraded: the model gave a source link that didn't appear in the actual search results, so it was removed.",
      });
    }
  }

  let strippedHookLinks = 0;
  const hooks: DossierHook[] = output.hooks.slice(0, 3).map((h, i) => {
    const check = lookup(h.sourceUrl);
    if (h.sourceUrl && !check.verified) strippedHookLinks++;
    const sourceDate = h.sourceDate ?? check.source?.pageAge ?? null;
    return {
      ...h,
      rank: i + 1,
      sourceUrl: check.verified ? h.sourceUrl : null,
      sourceTitle: check.verified ? (h.sourceTitle ?? check.source?.title ?? null) : null,
      sourceDate: check.verified ? sourceDate : null,
      sourceVerified: check.verified,
      stale: check.verified ? isStale(parseLooseDate(sourceDate, now), now) : false,
    };
  });

  // v2: public footprint. A footprint item IS a link, so an unverified one is dropped, not downgraded.
  let droppedFootprint = 0;
  const footprint: DossierFootprintItem[] = [];
  for (const f of output.footprint ?? []) {
    const check = lookup(f.sourceUrl);
    if (!check.verified) {
      droppedFootprint++;
      continue;
    }
    const date = f.sourceDate ?? check.source?.pageAge ?? null;
    footprint.push({ ...f, sourceDate: date, stale: isStale(parseLooseDate(date, now), now) });
  }

  // v2: corporate card. API data wins; otherwise use the model's site: search findings, verified link by link.
  let corporate: CorporateFootprint | null = ctx.corporate ?? null;
  const mc = output.corporate;
  if (!corporate && mc && lookup(mc.sourceUrl).verified) {
    const signals = (mc.signals ?? [])
      .filter((s) => lookup(s.sourceUrl).verified)
      .map((s) => ({ label: s.label, detail: s.detail, date: s.date, tone: "neutral" as const, url: s.sourceUrl }));
    corporate = {
      source: "web-search",
      company: {
        name: mc.companyName,
        number: mc.companyNumber || null,
        status: mc.status || null,
        incorporatedOn: mc.incorporatedOn || null,
        city: mc.city || null,
        sic: (mc.sicCodes ?? []).map((c) => {
          const m = c.match(/\d{5}/);
          return { code: m ? m[0] : c, label: m ? c.replace(m[0], "").replace(/^[\s\-:–]+/, "").trim() || null : null };
        }),
        url: mc.sourceUrl,
      },
      officer: mc.officerRole
        ? { name: output.name, role: mc.officerRole, appointedOn: mc.officerAppointedOn || null, isPsc: /significant control|psc/i.test(mc.officerRole), otherActive: (mc.otherDirectorships ?? []).map((c) => ({ company: c, role: "Director", appointedOn: null })), url: mc.sourceUrl }
        : null,
      signals,
      notes: ["From Companies House pages found by web search (no API key set). Add a free key in Settings for fuller, faster data."],
      retrievedAt: now.toISOString(),
    };
  } else if (!corporate && mc) {
    droppedFootprint++;
  }

  const bannedPhrases = scanDossierText(output);

  const meta: Dossier["meta"] = {
    mode: ctx.mode,
    generatedAt: now.toISOString(),
    model: ctx.model,
    demo: Boolean(ctx.demo),
    sources: ctx.searchSources,
    searchCount: ctx.searchCount,
    bannedPhrases,
    truncatedInput: ctx.truncatedInput,
    downgradedFacts,
    strippedHookLinks,
    repaired: ctx.repaired,
    emailRegenerated: ctx.emailRegenerated,
    engines: ctx.engines ?? [],
    notes: [...(ctx.notes ?? []), ...(droppedFootprint ? [`${droppedFootprint} footprint link${droppedFootprint > 1 ? "s" : ""} couldn't be verified against the search results and ${droppedFootprint > 1 ? "were" : "was"} left out.`] : [])],
  };

  const base = {
    name: output.name,
    currentRole: output.currentRole,
    company: output.company,
    careerStage: output.careerStage,
    identityConfidence: output.identityConfidence,
    identityReason: output.identityReason,
    snapshot: output.snapshot,
    hooks,
    verifiedFacts,
    inferences,
    landmines: output.landmines,
    objections: output.objections.slice(0, 4),
    footprint,
    corporate,
    osintContacts: ctx.osintContacts ?? [],
    meta,
  };

  if (ctx.mode === "telethon" && "opener" in output.scripts) {
    return { ...base, mode: "telethon", scripts: output.scripts };
  }
  if (ctx.mode === "sdr" && "coldEmail" in output.scripts) {
    return { ...base, mode: "sdr", scripts: output.scripts };
  }
  throw new Error("Scripts don't match the selected mode.");
}

/** Scans everything a caller might say or send. */
export function scanDossierText(output: Pick<ModelOutput, "snapshot" | "hooks" | "objections" | "scripts">): BannedHit[] {
  const fields: Record<string, string> = { Snapshot: output.snapshot };
  output.hooks.forEach((h, i) => {
    fields[`Hook ${i + 1}`] = `${h.headline} ${h.detail}`;
  });
  output.objections.forEach((o) => {
    fields[`Objection: ${o.label}`] = o.pivot;
  });
  const s = output.scripts as Record<string, unknown>;
  const labels: Record<string, string> = {
    opener: "Call opener",
    transitionToAsk: "Transition to the ask",
    coldEmailSubject: "Email subject",
    coldEmail: "Cold email",
    callOpener: "Cold-call opener",
    linkedinNote: "LinkedIn note",
  };
  for (const [k, v] of Object.entries(s)) {
    if (typeof v === "string") fields[labels[k] ?? k] = v;
    if (Array.isArray(v)) v.forEach((q, i) => (fields[`Rapport question ${i + 1}`] = String(q)));
  }
  return scanFields(fields);
}
