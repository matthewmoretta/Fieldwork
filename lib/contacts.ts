/**
 * Multi-source contact waterfall: pure, client-safe utilities.
 *
 * Paste raw text from several free browser extensions (Apollo, Lusha, Kaspr,
 * LinkedIn…) and this:
 *   1. extracts every email address and phone number,
 *   2. normalises them (UK numbers to +44 E.164, so "+44 7700…" and
 *      "07700…" are the same number; emails lower-cased),
 *   3. works out which source each came from (the nearest source label, or
 *      separate pasted blocks when there are no labels),
 *   4. classifies and ranks them, consensus first, so the caller always
 *      dials the highest-probability direct mobile first.
 *
 * No network, no paid APIs.
 */

/* ------------------------------------------------------------------ */
/* Sources                                                             */
/* ------------------------------------------------------------------ */

export const KNOWN_SOURCES: { name: string; re: RegExp }[] = [
  { name: "Apollo", re: /\bapollo(?:\.io)?\b/i },
  { name: "Lusha", re: /\blusha\b/i },
  { name: "Kaspr", re: /\bkaspr\b/i },
  { name: "LinkedIn", re: /\blinked\s?in\b|\bsales navigator\b/i },
  { name: "ZoomInfo", re: /\bzoom\s?info\b/i },
  { name: "Cognism", re: /\bcognism\b/i },
  { name: "RocketReach", re: /\brocket\s?reach\b/i },
  { name: "ContactOut", re: /\bcontact\s?out\b/i },
  { name: "SignalHire", re: /\bsignal\s?hire\b/i },
  { name: "Hunter", re: /\bhunter(?:\.io)?\b/i },
  { name: "Seamless", re: /\bseamless(?:\.ai)?\b/i },
  { name: "Clearbit", re: /\bclearbit\b/i },
];

export const MANUAL_SOURCE = "Entered by you";

/* ------------------------------------------------------------------ */
/* Phones                                                              */
/* ------------------------------------------------------------------ */

export type PhoneKind = "mobile" | "landline" | "non-geographic" | "freephone" | "premium" | "international";

export type ParsedPhone = {
  e164: string; // +447700900461
  display: string; // 07700 900461 (UK) or +1 415 555 0101 style for others
  kind: PhoneKind;
  ext: string | null;
};

/**
 * Normalises one raw phone string. Returns null for anything that isn't
 * confidently a phone number (dates, years, IDs, salaries…).
 */
export function normalisePhone(raw: string): ParsedPhone | null {
  let s = raw.trim();
  let ext: string | null = null;
  const extMatch = s.match(/\s*(?:ext\.?|extn\.?|extension|x)\s*:?\s*(\d{1,6})\s*$/i);
  if (extMatch) {
    ext = extMatch[1]!;
    s = s.slice(0, extMatch.index);
  }
  // "+44 (0)20 …": the (0) is a display convention, not a digit to dial.
  s = s.replace(/^(\+|00)\s*44\s*\(\s*0\s*\)/, "+44");
  if (/[^\d\s()+.\-/]/.test(s)) return null;
  const plus = s.trim().startsWith("+");
  let digits = s.replace(/\D/g, "");
  if (!plus && digits.startsWith("00")) digits = digits.slice(2);
  else if (!plus && digits.startsWith("0")) {
    if (digits.length !== 11) return null; // UK national numbers are 0 + 10 digits
    digits = `44${digits.slice(1)}`;
  } else if (!plus) {
    // A bare 10-digit number starting with 7 is a UK mobile that lost its 0 (common in CSV exports).
    if (/^7\d{9}$/.test(digits)) digits = `44${digits}`;
    else return null;
  }
  if (digits.length < 8 || digits.length > 15) return null;
  const e164 = `+${digits}`;
  if (digits.startsWith("44")) {
    const national = digits.slice(2);
    if (national.length !== 10) return null;
    return { e164, display: formatUk(`0${national}`), kind: ukKind(national), ext };
  }
  return { e164, display: `+${digits.replace(/^(\d{1,3})(\d{3})(\d{3})(\d+)$/, "$1 $2 $3 $4")}`, kind: "international", ext };
}

function ukKind(national: string): PhoneKind {
  if (/^7[1-57-9]/.test(national)) return "mobile"; // 070 personal numbers and 076 pagers excluded
  if (/^[12]/.test(national)) return "landline";
  if (/^80/.test(national)) return "freephone";
  if (/^9/.test(national)) return "premium";
  return "non-geographic"; // 03, 084, 087
}

/** Groups a UK national number the way people write it. */
export function formatUk(n: string): string {
  if (/^02/.test(n)) return `${n.slice(0, 3)} ${n.slice(3, 7)} ${n.slice(7)}`; // 020 7946 0321
  if (/^01\d1/.test(n) || /^011/.test(n)) return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`; // 0161 496 0000
  if (/^0[38]/.test(n)) return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`; // 0300 123 4567
  return `${n.slice(0, 5)} ${n.slice(5)}`; // 07700 900461, 01632 960718
}

const PHONE_CANDIDATE =
  /(?:(?:\+|00)\s?\d{1,3}[\s.\-]?(?:\(\s?0\s?\)[\s.\-]?)?|\(?0)\d[\d\s.\-()]{6,16}\d(?:\s*(?:ext\.?|extn\.?|extension|x)\s*:?\s*\d{1,6})?|\b7\d{9}\b/gi;

/* ------------------------------------------------------------------ */
/* Emails                                                              */
/* ------------------------------------------------------------------ */

export type EmailKind = "work" | "personal" | "generic";

const EMAIL_CANDIDATE = /[a-z0-9](?:[a-z0-9._%+'\-]{0,63})@(?:[a-z0-9](?:[a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}/gi;

export const PERSONAL_DOMAINS = [
  "gmail.com", "googlemail.com", "hotmail.com", "hotmail.co.uk", "outlook.com", "live.com", "live.co.uk",
  "yahoo.com", "yahoo.co.uk", "icloud.com", "me.com", "btinternet.com", "sky.com", "aol.com", "protonmail.com",
  "proton.me", "virginmedia.com", "talktalk.net", "msn.com",
];

const GENERIC_LOCAL = /^(info|sales|hello|hi|contact|contactus|enquiries|enquiry|inquiries|admin|office|support|help|team|accounts|finance|billing|hr|careers|jobs|recruitment|press|media|marketing|reception|mail|post|general|service|customerservice|noreply|no-reply|donotreply|webmaster|privacy|legal|events)$/i;

export function normaliseEmail(raw: string): { email: string; kind: EmailKind } | null {
  const email = raw.trim().replace(/^mailto:/i, "").replace(/[.,;:]+$/, "").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/.test(email)) return null;
  const [local, domain] = email.split("@") as [string, string];
  if (/\.(png|jpe?g|gif|svg|webp)$/.test(domain)) return null; // image@2x.png style false positives
  if (GENERIC_LOCAL.test(local)) return { email, kind: "generic" };
  if (PERSONAL_DOMAINS.includes(domain)) return { email, kind: "personal" };
  return { email, kind: "work" };
}

/* ------------------------------------------------------------------ */
/* Typos (used by the UI and by /api/verify-contact)                   */
/* ------------------------------------------------------------------ */

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}

const TLD_FIXES: [RegExp, string][] = [
  [/\.con$/, ".com"],
  [/\.cmo$/, ".com"],
  [/\.ocm$/, ".com"],
  [/\.comm$/, ".com"],
  [/\.co\.k$/, ".co.uk"],
  [/\.couk$/, ".co.uk"],
  [/\.uk\.co$/, ".co.uk"],
];

/** Suggests a correction for an obviously mistyped domain (gmial.com → gmail.com, acme.con → acme.com). */
export function suggestDomain(domain: string): string | null {
  const d = domain.toLowerCase();
  for (const [re, fix] of TLD_FIXES) if (re.test(d)) return d.replace(re, fix);
  if (PERSONAL_DOMAINS.includes(d)) return null;
  let best: { domain: string; dist: number } | null = null;
  for (const p of PERSONAL_DOMAINS) {
    const dist = editDistance(d, p);
    if (dist > 0 && dist <= 2 && (!best || dist < best.dist)) best = { domain: p, dist };
  }
  return best?.domain ?? null;
}

/* ------------------------------------------------------------------ */
/* Extraction with source attribution                                  */
/* ------------------------------------------------------------------ */

export type Tier = "consensus" | "direct-mobile" | "direct-line" | "work-email" | "personal-email" | "switchboard";

export const TIER_LABEL: Record<Tier, string> = {
  consensus: "Consensus (2+ sources)",
  "direct-mobile": "Single Source (Direct Mobile)",
  "direct-line": "Single Source (Direct Line)",
  "work-email": "Single Source (Work Email)",
  "personal-email": "Single Source (Personal Email)",
  switchboard: "Switchboard / Generic",
};

const TIER_ORDER: Tier[] = ["consensus", "direct-mobile", "direct-line", "work-email", "personal-email", "switchboard"];

export type Contact = {
  id: string; // stable key: the normalised value
  type: "phone" | "email";
  value: string; // E.164 or lower-case email
  display: string;
  href: string;
  kind: PhoneKind | EmailKind;
  ext: string | null;
  sources: string[]; // distinct sources, in first-seen order
  occurrences: number; // how many times it appeared in total
  hints: string[]; // nearby labels such as "mobile", "direct", "main line"
  tier: Tier;
};

export type ContactInput = {
  text?: string; // the paste
  manualPhone?: string;
  manualEmail?: string;
};

type Hit = { type: "phone" | "email"; value: string; display: string; kind: PhoneKind | EmailKind; ext: string | null; source: string; hints: string[] };

function sourceLabelOn(line: string): string | null {
  // A line that's mostly a heading ("--- Lusha ---", "Apollo:", "From Kaspr") names a source.
  for (const s of KNOWN_SOURCES) if (s.re.test(line)) return s.name;
  return null;
}

function hintsOn(line: string): string[] {
  const h: string[] = [];
  if (/\b(mobile|mob|cell|m)\s*[:.]|\bmobile\b|\bcell\b/i.test(line)) h.push("mobile");
  if (/\b(direct|ddi|dd)\b/i.test(line)) h.push("direct");
  if (/\b(office|main|switchboard|hq|reception|head office|company phone|corporate)\b/i.test(line)) h.push("main line");
  if (/\b(work|business)\b/i.test(line)) h.push("work");
  if (/\b(personal|home)\b/i.test(line)) h.push("personal");
  return h;
}

/** Removes URLs (LinkedIn IDs and tracking numbers look like phones) and dates before scanning. */
function scrub(line: string): string {
  return line
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}\b/g, " ")
    .replace(/\b(19|20)\d{2}\s*[-–]\s*(?:(19|20)\d{2}|present|now)\b/gi, " ");
}

export function extractHits(input: ContactInput): Hit[] {
  const hits: Hit[] = [];
  const text = (input.text ?? "").replace(/\r\n?/g, "\n");
  const anyLabel = KNOWN_SOURCES.some((s) => s.re.test(text));
  // Without labels, separate pasted blocks (blank lines or --- rules) count as separate sources.
  let blockNo = 1;
  let current = anyLabel ? "Your paste" : "Paste block 1";
  let sawContentInBlock = false;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || (/^[-=_*#~]{3,}/.test(line) && !sourceLabelOn(line))) {
      if (!anyLabel && sawContentInBlock) {
        blockNo++;
        current = `Paste block ${blockNo}`;
        sawContentInBlock = false;
      }
      continue;
    }
    const label = sourceLabelOn(line);
    if (label) current = label;
    const hints = hintsOn(line);
    const clean = scrub(line);
    for (const m of clean.matchAll(EMAIL_CANDIDATE)) {
      const e = normaliseEmail(m[0]);
      if (e) {
        hits.push({ type: "email", value: e.email, display: e.email, kind: e.kind, ext: null, source: current, hints });
        sawContentInBlock = true;
      }
    }
    const noEmails = clean.replace(EMAIL_CANDIDATE, " ");
    for (const m of noEmails.matchAll(PHONE_CANDIDATE)) {
      const p = normalisePhone(m[0]);
      if (p) {
        hits.push({ type: "phone", value: p.e164, display: p.display, kind: p.kind, ext: p.ext, source: current, hints });
        sawContentInBlock = true;
      }
    }
    if (!sawContentInBlock && line) sawContentInBlock = true;
  }
  // One unlabelled block isn't "block 1 of 1": call it what it is.
  if (!anyLabel && hits.every((h) => h.source === "Paste block 1")) {
    for (const h of hits) if (h.source === "Paste block 1") h.source = "Your paste";
  }
  if (input.manualPhone?.trim()) {
    const p = normalisePhone(input.manualPhone);
    // The form field is labelled "Direct phone", so a landline typed there is a direct line.
    if (p) hits.push({ type: "phone", value: p.e164, display: p.display, kind: p.kind, ext: p.ext, source: MANUAL_SOURCE, hints: ["direct"] });
  }
  if (input.manualEmail?.trim()) {
    const e = normaliseEmail(input.manualEmail);
    if (e) hits.push({ type: "email", value: e.email, display: e.email, kind: e.kind, ext: null, source: MANUAL_SOURCE, hints: [] });
  }
  return hits;
}

function classify(c: Omit<Contact, "tier">): Tier {
  const generic =
    (c.type === "email" && c.kind === "generic") ||
    (c.type === "phone" && (c.kind === "freephone" || c.kind === "non-geographic" || c.kind === "premium"));
  if (generic) return "switchboard";
  const landlineIsMain = c.type === "phone" && (c.kind === "landline" || c.kind === "international") && !c.hints.includes("direct") && !c.hints.includes("mobile");
  if (c.sources.length >= 2 && !(landlineIsMain && c.hints.includes("main line"))) return "consensus";
  if (c.type === "phone") {
    if (c.kind === "mobile") return "direct-mobile";
    if (c.hints.includes("direct")) return "direct-line";
    if (c.kind === "international" && c.hints.includes("mobile")) return "direct-mobile";
    return "switchboard";
  }
  return c.kind === "personal" ? "personal-email" : "work-email";
}

/** Deduplicates hits into contacts, merging sources, then ranks them. */
export function mergeContacts(hits: Hit[]): Contact[] {
  const map = new Map<string, Omit<Contact, "tier">>();
  for (const h of hits) {
    const id = `${h.type}:${h.value}`;
    const existing = map.get(id);
    if (existing) {
      if (!existing.sources.includes(h.source)) existing.sources.push(h.source);
      existing.occurrences++;
      for (const x of h.hints) if (!existing.hints.includes(x)) existing.hints.push(x);
      if (!existing.ext && h.ext) existing.ext = h.ext;
    } else {
      map.set(id, {
        id,
        type: h.type,
        value: h.value,
        display: h.display,
        href: "",
        kind: h.kind,
        ext: h.ext,
        sources: [h.source],
        occurrences: 1,
        hints: [...h.hints],
      });
    }
  }
  // A number you typed in (usually from your CRM or alumni record) that an extension also
  // returns is genuine corroboration, so "Entered by you" counts as a source.
  const contacts: Contact[] = [...map.values()].map((c) => {
    const href = c.type === "phone" ? `tel:${c.value}${c.ext ? `,${c.ext}` : ""}` : `mailto:${c.value}`;
    return { ...c, href, tier: classify(c) };
  });
  return rankContacts(contacts);
}

const KIND_ORDER: Record<string, number> = { mobile: 0, landline: 1, international: 2, work: 3, personal: 4, "non-geographic": 5, freephone: 6, generic: 7, premium: 8 };

export function rankContacts(contacts: Contact[]): Contact[] {
  return [...contacts].sort(
    (a, b) =>
      TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) ||
      (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) ||
      b.sources.length - a.sources.length ||
      b.occurrences - a.occurrences,
  );
}

export function buildWaterfall(input: ContactInput): Contact[] {
  return mergeContacts(extractHits(input));
}

/** One-line summary for the paste box: "3 phones, 2 emails from Apollo, Lusha". */
export function summariseWaterfall(contacts: Contact[]): string {
  if (!contacts.length) return "";
  const phones = contacts.filter((c) => c.type === "phone").length;
  const emails = contacts.length - phones;
  const sources = [...new Set(contacts.flatMap((c) => c.sources))].filter((s) => s !== MANUAL_SOURCE && !s.startsWith("Paste block") && s !== "Your paste");
  const parts = [phones && `${phones} phone${phones === 1 ? "" : "s"}`, emails && `${emails} email${emails === 1 ? "" : "s"}`].filter(Boolean).join(", ");
  const consensus = contacts.filter((c) => c.tier === "consensus").length;
  return `Found ${parts}${sources.length ? ` from ${sources.join(", ")}` : ""}${consensus ? ` · ${consensus} confirmed by 2+ sources` : ""}.`;
}

/**
 * Replaces phone numbers and email addresses in text before it's sent to the
 * model. Research doesn't need them (data minimisation), and it keeps
 * extension dumps from bloating the prompt.
 */
export function redactContacts(text: string): string {
  return text
    .replace(EMAIL_CANDIDATE, "[email]")
    .split("\n")
    .map((line) => {
      if (/https?:\/\//i.test(line)) return line; // leave URLs (and their IDs) intact
      return line.replace(PHONE_CANDIDATE, (m) => (normalisePhone(m) ? "[phone]" : m));
    })
    .join("\n");
}
