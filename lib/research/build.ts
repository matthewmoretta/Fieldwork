import type { BannedHit, Dossier, DossierHook, Mode, ModelOutput, Source } from "@/lib/schema";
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
    notes: ctx.notes ?? [],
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
