import { extractHits, MANUAL_SOURCE, KNOWN_SOURCES, type EmailKind, type PhoneKind } from "./contacts";
import type { DbResult } from "./b2b";
import { domainFrom } from "./b2b";

/**
 * The Evidence-Weighted Contact Overseer.
 *
 * 1. Gather every candidate phone and email from (a) B2B databases, (b) the
 *    pasted or bookmarklet extension dump and manual fields, (c) public search
 *    snippets, then attach (d) DNS MX and verifier results.
 * 2. Group identical values (+44 7… and 07… are one number) and record every
 *    piece of evidence: which provider, through which channel, tied to which
 *    company, current or previous job.
 * 3. Score deterministically: consensus across INDEPENDENT providers (Apollo's
 *    API and Apollo's extension are one provider), direct mobiles above
 *    switchboards, MX- or verifier-confirmed work emails above unverified ones.
 * 4. Contextual Evidence Override: if the majority value is tied to a PREVIOUS
 *    employer (or won't deliver, or is on a do-not-call list) and an outlier
 *    has concrete evidence for the CURRENT role, the outlier is promoted to #1
 *    with a one-line reason.
 * 5. Anything still ambiguous is listed as a conflict for an optional AI
 *    cross-check (see lib/server/overseerAi.ts), which only ever sees masked
 *    candidates (no digits, no full addresses) and can only pick among them.
 */

export type Channel = "database" | "extension" | "paste" | "manual" | "osint";
export type Evidence = { provider: string; channel: Channel; company: string | null; current: boolean | null; label: string; doNotCall: boolean; url?: string };
export type MxState = "valid" | "no-mx-a-only" | "no-mail" | "no-domain" | "reserved" | "timeout" | "error" | "invalid";
export type VerifierState = "valid" | "invalid" | "accept_all" | "webmail" | "disposable" | "unknown";

export type LineStatus = "Direct Mobile" | "Direct Line" | "Switchboard" | "Do not call" | "MX Verified" | "Catch-all" | "Undeliverable" | "Unverified" | "Personal email" | "Generic inbox";

export type OverseerContact = {
  id: string;
  type: "phone" | "email";
  value: string;
  display: string;
  href: string;
  kind: PhoneKind | EmailKind;
  ext: string | null;
  providers: string[];
  evidence: Evidence[];
  status: LineStatus;
  employer: "current" | "previous" | "unknown";
  flags: string[];
  score: number;
  override: string | null;
  mx: MxState | null;
  verifier: VerifierState | null;
};

export type OverseerContext = { currentCompany: string | null; currentDomain: string | null; previousCompanies: string[]; location: string | null };

export type Conflict = { type: "phone" | "email"; ids: string[]; reason: string };

export type OverseerResult = {
  contacts: OverseerContact[];
  topPhoneId: string | null;
  topEmailId: string | null;
  reasoning: { phone: string | null; email: string | null };
  conflicts: Conflict[];
  aiChecked: boolean;
  context: OverseerContext;
};

export type OverseerInput = {
  paste?: { text: string; manualPhone?: string; manualEmail?: string };
  databases?: DbResult[];
  osint?: { type: "phone" | "email"; value: string; display: string; url: string; title: string; engines: string[] }[];
  mx?: Record<string, MxState>;
  verifier?: Record<string, VerifierState>;
  context: OverseerContext;
};

/* -------------------------------- helpers -------------------------------- */

export function companySlug(name: string | null | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\b(the|limited|ltd|plc|llp|inc|incorporated|group|holdings?|uk|co|company|gmbh|sas|bv)\b\.?/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Does an email domain belong to this company? "halden-analytics.co.uk" ↔ "Halden Analytics Ltd". */
export function domainMatchesCompany(domain: string, company: string | null | undefined): boolean {
  const slug = companySlug(company);
  if (slug.length < 3) return false;
  const root = domain.toLowerCase().split(".")[0]!.replace(/[^a-z0-9]/g, "");
  return root === slug || (root.length >= 5 && (slug.startsWith(root) || root.startsWith(slug)));
}

const sameCompany = (a: string | null | undefined, b: string | null | undefined) => {
  const x = companySlug(a);
  const y = companySlug(b);
  return x.length >= 3 && y.length >= 3 && (x === y || x.startsWith(y) || y.startsWith(x));
};

const PROVIDER_NAMES = new Set(KNOWN_SOURCES.map((s) => s.name));
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/* ------------------------------- gathering ------------------------------- */

type Draft = Omit<OverseerContact, "status" | "employer" | "flags" | "score" | "override" | "mx" | "verifier">;

function add(map: Map<string, Draft>, h: { type: "phone" | "email"; value: string; display: string; kind: PhoneKind | EmailKind; ext: string | null }, ev: Evidence) {
  const id = `${h.type}:${h.value}`;
  const d = map.get(id) ?? { id, type: h.type, value: h.value, display: h.display, href: h.type === "phone" ? `tel:${h.value}${h.ext ? `,${h.ext}` : ""}` : `mailto:${h.value}`, kind: h.kind, ext: h.ext, providers: [], evidence: [] };
  if (!d.providers.includes(ev.provider)) d.providers.push(ev.provider);
  d.evidence.push(ev);
  if (!d.ext && h.ext) {
    d.ext = h.ext;
    d.href = `tel:${d.value},${h.ext}`;
  }
  map.set(id, d);
}

export function gatherCandidates(input: OverseerInput): Map<string, Draft> {
  const map = new Map<string, Draft>();
  // (b) paste / bookmarklet dump and the manual fields
  if (input.paste) {
    for (const h of extractHits({ text: input.paste.text, manualPhone: input.paste.manualPhone, manualEmail: input.paste.manualEmail })) {
      const channel: Channel = h.source === MANUAL_SOURCE ? "manual" : PROVIDER_NAMES.has(h.source) ? "extension" : "paste";
      const label = h.hints.includes("mobile") ? "mobile" : h.hints.includes("direct") ? "direct" : h.hints.includes("main line") ? "office" : h.type === "email" ? "work" : "unknown";
      add(map, h, { provider: h.source, channel, company: null, current: null, label, doNotCall: false });
    }
  }
  // (a) B2B databases
  for (const db of input.databases ?? []) {
    if (db.status !== "ok") continue;
    for (const c of db.contacts) {
      const [h] = extractHits(c.type === "phone" ? { manualPhone: c.raw } : { manualEmail: c.raw });
      if (!h) continue;
      add(map, h, { provider: db.source, channel: "database", company: c.company, current: c.current, label: c.label, doNotCall: c.doNotCall });
    }
  }
  // (c) public search snippets
  for (const o of input.osint ?? []) {
    const [h] = extractHits(o.type === "phone" ? { manualPhone: o.value } : { manualEmail: o.value });
    if (!h) continue;
    add(map, h, { provider: "Public web", channel: "osint", company: null, current: null, label: "unknown", doNotCall: false, url: o.url });
  }
  return map;
}

/* -------------------------------- scoring -------------------------------- */

function classify(d: Draft, input: OverseerInput): OverseerContact {
  const ctx = input.context;
  const flags: string[] = [];
  const labels = d.evidence.map((e) => e.label);
  const dnc = d.evidence.some((e) => e.doNotCall);
  const mx = d.type === "email" ? (input.mx?.[d.value] ?? null) : null;
  const verifier = d.type === "email" ? (input.verifier?.[d.value] ?? null) : null;

  // Which employer does this belong to?
  let employer: OverseerContact["employer"] = "unknown";
  if (d.type === "email") {
    const domain = d.value.split("@")[1]!;
    const isCurrent = (ctx.currentDomain && domain === ctx.currentDomain) || domainMatchesCompany(domain, ctx.currentCompany);
    const isPrevious = ctx.previousCompanies.some((c) => domainMatchesCompany(domain, c));
    if (isCurrent && !isPrevious) employer = "current";
    else if (isPrevious && !isCurrent) employer = "previous";
  }
  if (employer === "unknown") {
    // Company-level evidence. Mixed signals (one source says old job, another says current) stay "unknown".
    const prev = d.evidence.some((e) => e.current === false || (e.company && ctx.previousCompanies.some((c) => sameCompany(c, e.company)) && !sameCompany(e.company, ctx.currentCompany)));
    const curr = d.evidence.some((e) => (e.company && sameCompany(e.company, ctx.currentCompany)) || (e.current === true && d.type === "email" && !e.company));
    if (prev && !curr) employer = "previous";
    else if (curr && !prev) employer = "current";
  }

  let score = 0;
  let status: LineStatus;
  const office = labels.includes("office") && !labels.includes("mobile") && !labels.includes("direct");
  if (d.type === "phone") {
    const directish = labels.includes("direct") || labels.includes("mobile");
    if (d.kind === "mobile" || (d.kind === "international" && labels.includes("mobile"))) {
      score = 50;
      status = "Direct Mobile";
    } else if ((d.kind === "landline" || d.kind === "international") && directish && !office) {
      score = 40;
      status = "Direct Line";
    } else {
      score = 8;
      status = "Switchboard";
    }
    if (dnc) {
      score -= 30;
      status = "Do not call";
      flags.push("On a do-not-call register");
    }
  } else {
    if (d.kind === "generic") {
      score = 5;
      status = "Generic inbox";
    } else if (d.kind === "personal") {
      score = 22;
      status = "Personal email";
    } else {
      score = 45;
      status = "Unverified";
    }
    if (mx === "valid" && d.kind === "work") {
      score += 8;
      status = "MX Verified";
    }
    if (mx === "no-mx-a-only") score -= 10;
    if (verifier === "valid") {
      score += 12;
      if (d.kind === "work") status = "MX Verified";
    }
    if (verifier === "accept_all") {
      score -= 2;
      if (d.kind === "work") status = "Catch-all";
    }
    if (verifier === "disposable") score -= 40;
    if (mx === "no-domain" || mx === "no-mail" || mx === "invalid" || verifier === "invalid") {
      score -= 60;
      status = "Undeliverable";
      flags.push(verifier === "invalid" ? "Verifier says this address bounces" : "No mail server for this domain");
    }
  }

  // Consensus: each extra INDEPENDENT provider adds weight (capped). Switchboards don't gain.
  const extra = Math.min(3, d.providers.length - 1);
  if (status !== "Switchboard" && status !== "Generic inbox") score += extra * 12;

  if (employer === "current") score += 20;
  if (employer === "previous") {
    score -= 35;
    flags.push("Linked to a previous employer");
  }

  return { ...d, status, employer, flags, score, override: null, mx, verifier };
}

const isUsable = (c: OverseerContact) => c.status !== "Undeliverable" && c.status !== "Do not call" && c.status !== "Switchboard" && c.status !== "Generic inbox";

function explainOverride(top: OverseerContact, majority: OverseerContact, ctx: OverseerContext): string | null {
  const n = majority.providers.length;
  const majorityCompany = majority.evidence.find((e) => e.company && !sameCompany(e.company, ctx.currentCompany))?.company ?? ctx.previousCompanies[0] ?? "a previous employer";
  const here = top.type === "email" ? `matches current employer domain (${top.value.split("@")[1]})` : `tied to ${ctx.currentCompany ?? "their current employer"}`;
  if (majority.employer === "previous" && top.employer === "current") return `Outlier selected: ${here}; the ${n}-source majority ${top.type === "email" ? "address" : "number"} is linked to their previous role at ${majorityCompany}.`;
  if (majority.status === "Undeliverable") return `Outlier selected: the ${n}-source majority address won't deliver (${majority.flags[0]?.toLowerCase() ?? "no mail server"}).`;
  if (majority.status === "Do not call") return `Outlier selected: the ${n}-source majority number is on a do-not-call register.`;
  if (majority.employer === "previous") return `Outlier selected: the ${n}-source majority ${top.type === "email" ? "address" : "number"} is linked to a previous employer (${majorityCompany}).`;
  if (top.type === "email" && top.employer === "current" && majority.employer !== "current")
    return `Outlier selected: matches current employer domain (${top.value.split("@")[1]}); the ${n}-source majority address (at ${majority.value.split("@")[1]}) doesn't.`;
  return null;
}

function reason(c: OverseerContact | undefined, all: OverseerContact[]): string | null {
  if (!c) return null;
  if (c.override) return c.override;
  const rivals = all.filter((x) => x.type === c.type && x.id !== c.id && isUsable(x));
  const what =
    c.type === "phone"
      ? c.status === "Direct Mobile"
        ? "direct mobile"
        : c.status === "Direct Line"
          ? "direct line"
          : "best available line"
      : c.status === "MX Verified"
        ? `MX-verified at ${c.value.split("@")[1]}`
        : c.status === "Catch-all"
          ? "catch-all domain, so delivery can't be confirmed"
          : c.status === "Personal email"
            ? "personal address; use a work email if one appears"
            : "not yet verified";
  const employer = c.employer === "current" ? "; matches their current employer" : "";
  if (c.providers.length >= 2) return `Confirmed by ${list(c.providers)}; ${what}${employer}.`;
  if (!rivals.length) return `Only source is ${c.providers[0]}; nothing disagrees. ${what.charAt(0).toUpperCase()}${what.slice(1)}${employer}.`;
  return `Single source (${c.providers[0]}), with ${rivals.length} other ${c.type === "phone" ? "number" : "address"}${rivals.length > 1 ? "es" : ""} on file; ranked first on ${c.employer === "current" ? "current-employer evidence" : "line quality"}. Confirm it on the call.`;
}

/** Deterministic resolution: consensus first, then the evidence override. */
export function resolveContacts(input: OverseerInput): OverseerResult {
  const contacts = [...gatherCandidates(input).values()].map((d) => classify(d, input));
  const conflicts: Conflict[] = [];

  for (const type of ["phone", "email"] as const) {
    const pool = contacts.filter((c) => c.type === type && c.status !== "Switchboard" && c.status !== "Generic inbox");
    if (pool.length < 2) continue;
    const byScore = [...pool].sort((a, b) => b.score - a.score);
    const byVotes = [...pool].sort((a, b) => b.providers.length - a.providers.length || b.score - a.score);
    const top = byScore[0]!;
    const majority = byVotes[0]!;
    if (top.id !== majority.id && majority.providers.length >= 2 && top.providers.length < majority.providers.length && isUsable(top)) {
      top.override = explainOverride(top, majority, input.context) ?? `Outlier selected over a ${majority.providers.length}-source majority on stronger evidence.`;
    }
    // Ambiguity worth an AI cross-check: two or more usable rivals, no employer evidence either way, close scores.
    const usable = byScore.filter(isUsable);
    if (usable.length >= 2 && !top.override) {
      const [a, b] = usable as [OverseerContact, OverseerContact];
      const undecided = a.employer === "unknown" && b.employer === "unknown";
      if (undecided && a.score - b.score < 15) conflicts.push({ type, ids: usable.slice(0, 4).map((c) => c.id), reason: `${usable.length} plausible ${type === "phone" ? "numbers" : "addresses"} with no evidence tying any to the current role.` });
    }
  }

  const ranked = [...contacts].sort((a, b) => Number(Boolean(b.override)) - Number(Boolean(a.override)) || b.score - a.score);
  const topPhone = ranked.find((c) => c.type === "phone" && isUsable(c)) ?? ranked.find((c) => c.type === "phone" && c.status !== "Do not call");
  const topEmail = ranked.find((c) => c.type === "email" && isUsable(c)) ?? ranked.find((c) => c.type === "email" && c.status !== "Undeliverable");
  return {
    contacts: ranked,
    topPhoneId: topPhone?.id ?? null,
    topEmailId: topEmail?.id ?? null,
    reasoning: { phone: reason(topPhone, ranked), email: reason(topEmail, ranked) },
    conflicts,
    aiChecked: false,
    context: input.context,
  };
}

/**
 * Past employers from pasted LinkedIn text: lines like "Head of Platform, Fernbrook
 * Payments (2019–2024)" or "Fernbrook Payments · 2019 - 2024". Roles that end in
 * "present" or "now" are current, so they're skipped.
 */
export function previousCompaniesFromText(text: string, currentCompany: string | null): string[] {
  const out = new Set<string>();
  const re = /(?:^|[,·|]\s*|\bat\s+)([A-Z][\p{L}0-9&'’. -]{1,60}?)\s*[(·,]\s*(?:[A-Z][a-z]{2,8}\s+)?(?:19|20)\d{2}\s*[–—-]\s*(?:[A-Z][a-z]{2,8}\s+)?(?:19|20)\d{2}\b/gmu;
  for (const m of text.matchAll(re)) {
    const name = m[1]!.replace(/\s+/g, " ").replace(/^.*\bat\s+/, "").trim();
    if (name.split(" ").length > 6 || sameCompany(name, currentCompany)) continue;
    out.add(name);
  }
  return [...out].slice(0, 8);
}

/** The best guess at the current employer and domain, from the dossier plus what the databases agree on. */
export function deriveContext(base: { company: string | null; location?: string | null; pastedText?: string }, dbs: DbResult[]): OverseerContext {
  const people = dbs.filter((d) => d.status === "ok" && d.person).map((d) => d.person!);
  const company = base.company || people.find((p) => p.company)?.company || null;
  const domains = people.filter((p) => p.domain && (!company || sameCompany(p.company, company) || domainMatchesCompany(p.domain, company))).map((p) => p.domain!);
  const counts = new Map<string, number>();
  for (const d of domains) counts.set(d, (counts.get(d) ?? 0) + 1);
  const currentDomain = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const previous = [...new Set([...people.flatMap((p) => p.previousCompanies), ...previousCompaniesFromText(base.pastedText ?? "", company)])].filter((c) => !sameCompany(c, company));
  return { currentCompany: company, currentDomain: currentDomain ? domainFrom(currentDomain) : null, previousCompanies: previous, location: base.location ?? people.find((p) => p.location)?.location ?? null };
}

/* ----------------------------- AI cross-check ----------------------------- */

export type AiVerdict = { phone?: { pick: string | null; reason: string } | null; email?: { pick: string | null; reason: string } | null };

/**
 * What the AI sees: masked candidates. No digits, no local parts of emails, so
 * contact details never leave Fieldwork. It can only choose among these ids.
 */
export function maskedForAi(result: OverseerResult) {
  const ids = new Map<string, string>();
  let p = 0;
  let e = 0;
  const candidates = result.contacts
    .filter((c) => result.conflicts.some((k) => k.ids.includes(c.id)) || c.id === result.topPhoneId || c.id === result.topEmailId)
    .map((c) => {
      const alias = c.type === "phone" ? `P${++p}` : `E${++e}`;
      ids.set(alias, c.id);
      const local = c.type === "email" ? c.value.split("@")[0]! : "";
      return {
        id: alias,
        type: c.type,
        what:
          c.type === "phone"
            ? `${c.kind === "mobile" ? "UK mobile" : c.kind === "landline" ? `UK landline (area ${c.display.split(" ")[0]})` : c.kind}`
            : `email at ${c.value.split("@")[1]} (${/^[a-z]+\.[a-z]+$/.test(local) ? "first.last" : /^[a-z]$|^[a-z][a-z\-]+$/.test(local) ? "single name" : "other pattern"})`,
        status: c.status,
        sources: c.evidence.map((x) => `${x.provider} (${x.channel}${x.company ? `, says company: ${x.company}` : ""}${x.current === false ? ", marked previous job" : x.current === true ? ", marked current job" : ""})`),
        employerLink: c.employer,
      };
    });
  return { candidates, ids };
}

/** Applies a validated AI verdict: it may only pick an existing, usable candidate. */
export function applyAiVerdict(result: OverseerResult, verdict: AiVerdict, ids: Map<string, string>): OverseerResult {
  const contacts = result.contacts.map((c) => ({ ...c }));
  const next: OverseerResult = { ...result, contacts, aiChecked: true, reasoning: { ...result.reasoning } };
  for (const type of ["phone", "email"] as const) {
    const v = verdict[type];
    if (!v || !v.pick) continue;
    const id = ids.get(v.pick);
    const chosen = contacts.find((c) => c.id === id && c.type === type);
    if (!chosen || !isUsable(chosen)) continue;
    const why = v.reason.replace(/\s+/g, " ").trim().slice(0, 180);
    const currentTop = type === "phone" ? next.topPhoneId : next.topEmailId;
    if (chosen.id !== currentTop) {
      chosen.override = `AI cross-check: ${why}`;
      chosen.score = Math.max(...contacts.filter((c) => c.type === type).map((c) => c.score)) + 1;
      if (type === "phone") next.topPhoneId = chosen.id;
      else next.topEmailId = chosen.id;
      next.reasoning[type] = chosen.override;
    } else if (why) {
      next.reasoning[type] = `${next.reasoning[type] ?? ""} AI cross-check agrees: ${why}`.trim();
    }
  }
  next.contacts = contacts.sort((a, b) => Number(Boolean(b.override)) - Number(Boolean(a.override)) || b.score - a.score);
  return next;
}
