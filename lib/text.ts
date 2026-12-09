/**
 * Small, pure text helpers used by both the server and the UI.
 * Kept dependency-free so they are easy to unit test.
 */

/** Counts words the way a person would: runs of letters/digits, with apostrophes and hyphens kept inside words. */
export function countWords(text: string): number {
  const matches = text.trim().match(/[\p{L}\p{N}£$€%][\p{L}\p{N}'’\-.,£$€%]*/gu);
  return matches ? matches.length : 0;
}

/** Characters as LinkedIn counts them (code points, not UTF-16 units). */
export function countChars(text: string): number {
  return Array.from(text).length;
}

export const BANNED_PHRASES = [
  "I hope this finds you well",
  "delve",
  "testament to",
  "synergy",
  "dynamic leader",
  "reaching out",
  "I wanted to touch base",
  "circle back",
  "game-changer",
] as const;

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * One regex per phrase. Handles curly apostrophes, flexible whitespace,
 * simple inflections ("delves", "delving", "synergies", "circling back",
 * "reached out") and the unhyphenated "game changer".
 */
const BANNED_PATTERNS: { phrase: string; re: RegExp }[] = BANNED_PHRASES.map((phrase) => {
  let body = escapeRegex(phrase).replace(/\s+/g, "\\s+");
  switch (phrase) {
    case "delve":
      body = "delv(?:e|es|ed|ing)";
      break;
    case "synergy":
      body = "synerg(?:y|ies|istic)";
      break;
    case "reaching out":
      body = "(?:reaching|reach(?:ed)?)\\s+out";
      break;
    case "circle back":
      body = "circl(?:e|ed|ing)\\s+back";
      break;
    case "game-changer":
      body = "game[\\s-]?changers?";
      break;
    case "dynamic leader":
      body = "dynamic\\s+leaders?(?:hip)?";
      break;
  }
  return { phrase, re: new RegExp(`\\b${body}\\b`, "i") };
});

export function findBannedPhrases(text: string): string[] {
  const normalised = text.replace(/[’‘]/g, "'");
  return BANNED_PATTERNS.filter(({ re }) => re.test(normalised)).map(({ phrase }) => phrase);
}

/** Scans a set of named fields and reports each banned phrase with the field it was found in. */
export function scanFields(fields: Record<string, string | undefined | null>) {
  const hits: { field: string; phrase: string }[] = [];
  for (const [field, value] of Object.entries(fields)) {
    if (!value) continue;
    for (const phrase of findBannedPhrases(value)) hits.push({ field, phrase });
  }
  return hits;
}

/** Truncates a paste to `max` characters, preferring to cut at a line break. */
export function truncatePaste(text: string, max: number) {
  if (text.length <= max) return { text, truncated: null as null | { originalChars: number; keptChars: number } };
  let cut = text.slice(0, max);
  const lastBreak = cut.lastIndexOf("\n");
  if (lastBreak > max * 0.9) cut = cut.slice(0, lastBreak);
  return { text: cut, truncated: { originalChars: text.length, keptChars: cut.length } };
}

/** Normalises a URL for comparison: lower-case host, no www., no fragment, no tracking params, no trailing slash. */
export function normaliseUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    const drop: string[] = [];
    u.searchParams.forEach((_, k) => {
      if (/^(utm_|fbclid|gclid|mc_|ref$|trk)/i.test(k)) drop.push(k);
    });
    drop.forEach((k) => u.searchParams.delete(k));
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "") || "";
    const query = u.searchParams.toString();
    return `${host}${path}${query ? `?${query}` : ""}`;
  } catch {
    return null;
  }
}

/** Pulls every http(s) URL out of free text (e.g. a pasted LinkedIn dump). */
export function extractUrls(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"'()\[\]{}]+/gi) ?? [];
  return found.map((u) => u.replace(/[.,;:!?]+$/, ""));
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

/**
 * Parses the loose date strings we see from search results and the model:
 * "2025-03-14", "14/03/2025" (UK order), "March 14, 2025", "14 March 2025",
 * "Mar 2025", "2025", "3 days ago", "2 months ago".
 */
export function parseLooseDate(input: string | null | undefined, now: Date = new Date()): Date | null {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  let m: RegExpMatchArray | null;

  if ((m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/))) {
    return new Date(Date.UTC(+m[1]!, +m[2]! - 1, m[3] ? +m[3] : 1));
  }
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
    return new Date(Date.UTC(+m[3]!, +m[2]! - 1, +m[1]!));
  }
  if ((m = s.match(/^(\d+)\s+(minute|hour|day|week|month|year)s?\s+ago$/))) {
    const n = +m[1]!;
    const d = new Date(now);
    const unit = m[2];
    if (unit === "minute" || unit === "hour") return d;
    if (unit === "day") d.setUTCDate(d.getUTCDate() - n);
    if (unit === "week") d.setUTCDate(d.getUTCDate() - n * 7);
    if (unit === "month") d.setUTCMonth(d.getUTCMonth() - n);
    if (unit === "year") d.setUTCFullYear(d.getUTCFullYear() - n);
    return d;
  }
  if ((m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/))) {
    const mon = MONTHS[m[1]!.slice(0, m[1]!.startsWith("sept") ? 4 : 3)];
    if (mon !== undefined) return new Date(Date.UTC(+m[3]!, mon, +m[2]!));
  }
  if ((m = s.match(/^(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(\d{4})$/))) {
    const mon = MONTHS[m[2]!.slice(0, m[2]!.startsWith("sept") ? 4 : 3)];
    if (mon !== undefined) return new Date(Date.UTC(+m[3]!, mon, +m[1]!));
  }
  if ((m = s.match(/^([a-z]{3,9})\.?\s+(\d{4})$/))) {
    const mon = MONTHS[m[1]!.slice(0, 3)];
    if (mon !== undefined) return new Date(Date.UTC(+m[2]!, mon, 1));
  }
  if ((m = s.match(/^(\d{4})$/))) {
    return new Date(Date.UTC(+m[1]!, 0, 1));
  }
  const fallback = Date.parse(input);
  return Number.isNaN(fallback) ? null : new Date(fallback);
}

/** True when the date is more than `months` months before `now`. Unknown dates are not called stale. */
export function isStale(date: Date | null, now: Date = new Date(), months = 12): boolean {
  if (!date) return false;
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return date.getTime() < cutoff.getTime();
}

/** DD/MM/YYYY, British order. */
export function formatUkDate(input: Date | string | number | null | undefined): string {
  if (input === null || input === undefined || input === "") return "";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function formatUkDateTime(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${formatUkDate(d)} ${hh}:${mi}`;
}

/** Shows a source date in UK format where we can parse it, otherwise as given. */
export function displaySourceDate(raw: string | null | undefined): string {
  if (!raw) return "";
  const d = parseLooseDate(raw);
  if (!d) return raw;
  if (/ago$/i.test(raw.trim())) return raw.trim();
  return formatUkDate(d);
}

/** Swaps the [Caller name] / [Your name] placeholders for the caller's own first name, when they've set one. */
export function personalise(text: string, name: string): string {
  const n = name.trim();
  if (!n) return text;
  return text.replace(/\[(?:caller name|your name|caller|name of caller)\]/gi, n);
}

/** Returns the URL only if it's http(s); anything else (javascript:, data:) becomes undefined. */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
