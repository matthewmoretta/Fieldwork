import "server-only";
import type { CorporateFootprint } from "@/lib/schema";
import { formatUkDate, parseLooseDate } from "@/lib/text";

/**
 * UK Companies House public data API (free; register for a key in about a minute).
 *   Base URL: https://api.company-information.service.gov.uk
 *   Auth:     HTTP Basic, API key as the username, blank password
 *   Limit:    600 requests per 5 minutes per key
 *
 * One lookup makes at most ~7 requests, in parallel, within a few seconds.
 *
 * Privacy: only professional, public-register facts are kept: company status,
 * incorporation date, registered-office CITY, SIC codes, filings, charges,
 * and the officer's role, appointment date and other active directorships.
 * Officer date of birth, nationality, residence and addresses are never
 * read into the result.
 */

export const CH_API = "https://api.company-information.service.gov.uk";
export const CH_WEB = "https://find-and-update.company-information.service.gov.uk";

export type ChGet = (path: string) => Promise<unknown | null>; // null = 404

export class CompaniesHouseError extends Error {
  constructor(
    public code: "invalid_key" | "rate_limited" | "timeout" | "upstream",
    message: string,
  ) {
    super(message);
  }
}

export function makeChGet(apiKey: string, timeoutMs: number, fetchImpl: typeof fetch = fetch): ChGet {
  const auth = `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;
  return async (path) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${CH_API}${path}`, { headers: { Authorization: auth, Accept: "application/json" }, signal: ctrl.signal, cache: "no-store" });
      if (res.status === 404) return null;
      if (res.status === 401) throw new CompaniesHouseError("invalid_key", "Companies House rejected the API key. Check it in Settings.");
      if (res.status === 429) throw new CompaniesHouseError("rate_limited", "Companies House rate limit hit (600 requests per 5 minutes). Try again shortly.");
      if (!res.ok) throw new CompaniesHouseError("upstream", `Companies House returned an error (${res.status}).`);
      return await res.json();
    } catch (e) {
      if (e instanceof CompaniesHouseError) throw e;
      if (e instanceof Error && e.name === "AbortError") throw new CompaniesHouseError("timeout", "Companies House took too long to answer.");
      throw new CompaniesHouseError("upstream", "Couldn't reach Companies House.");
    } finally {
      clearTimeout(t);
    }
  };
}

/* --------------------------------- helpers -------------------------------- */

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as unknown[]).map(obj) : []);

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s\-'(])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
const humanise = (s: string) => {
  const t = s.replace(/[-_]/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Strips suffixes and punctuation so "Halden Analytics Ltd" matches "HALDEN ANALYTICS LIMITED". */
export function normaliseCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(the|limited|ltd|plc|llp|lp|inc|incorporated|holdings?|group|uk|company|co)\b\.?/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Guesses the company from a free-text "Role, Company" / "Role at Company" field. */
export function guessCompany(roleCompany: string): string | null {
  const s = roleCompany.trim();
  if (!s) return null;
  const parts = s.split(/\s+at\s+|\s*@\s*|\s*,\s*|\s+\|\s+|\s+[–—-]\s+/i).map((x) => x.trim()).filter(Boolean);
  if (parts.length >= 2) return parts[parts.length - 1]!;
  const ROLEISH = /\b(director|manager|head|vp|vice president|chief|officer|engineer|analyst|lead|founder|partner|consultant|executive|cto|ceo|cfo|coo|associate|specialist|student|graduate)\b/i;
  return ROLEISH.test(s) ? null : s;
}

/**
 * Companies House writes officers as "SURNAME, Forename Middle"; PSCs as
 * "Mr Forename Surname". Matches on surname plus first forename (or initial).
 */
export function officerMatches(chName: string, prospect: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\s,\-]/gu, "").replace(/\s+/g, " ").trim();
  const p = norm(prospect).replace(/,/g, "").split(" ").filter(Boolean);
  if (p.length < 2) return false;
  const pFirst = p[0]!;
  const pLast = p[p.length - 1]!;
  const c = norm(chName).replace(/^(mr|mrs|ms|miss|dr|sir|dame|prof)\s+/, "");
  let first: string, last: string;
  if (c.includes(",")) {
    const [sur, fore] = c.split(",") as [string, string];
    last = sur.trim().split(" ").pop() ?? "";
    first = (fore ?? "").trim().split(" ")[0] ?? "";
  } else {
    const t = c.split(" ");
    first = t[0] ?? "";
    last = t[t.length - 1] ?? "";
  }
  const sameLast = last.replace(/-/g, "") === pLast.replace(/-/g, "");
  const sameFirst = first === pFirst || (first.length === 1 && first === pFirst[0]) || (pFirst.length === 1 && pFirst === first[0]);
  return sameLast && sameFirst;
}

/** A short list of common SIC codes; anything else is shown as the bare code. */
export const SIC_LABELS: Record<string, string> = {
  "62011": "Ready-made interactive leisure and entertainment software",
  "62012": "Business and domestic software development",
  "62020": "IT consultancy",
  "62030": "Computer facilities management",
  "62090": "Other IT and computer services",
  "63110": "Data processing, hosting and related",
  "63120": "Web portals",
  "58290": "Other software publishing",
  "70100": "Activities of head offices",
  "70221": "Financial management",
  "70229": "Management consultancy",
  "73110": "Advertising agencies",
  "64999": "Financial intermediation n.e.c.",
  "66190": "Auxiliary financial services",
  "68100": "Buying and selling of own real estate",
  "68209": "Letting and operating of own or leased real estate",
  "69102": "Solicitors",
  "69201": "Accounting and auditing",
  "71129": "Other engineering activities",
  "72190": "Other research and experimental development",
  "74909": "Other professional, scientific and technical activities",
  "82990": "Other business support services",
  "85421": "First-degree level higher education",
  "86900": "Other human health activities",
  "10890": "Manufacture of other food products",
  "46390": "Non-specialised wholesale of food, beverages and tobacco",
  "47910": "Retail sale via mail order houses or via the Internet",
  "96090": "Other service activities n.e.c.",
};

const monthsAgo = (iso: string | null, now: Date) => {
  const d = parseLooseDate(iso);
  if (!d) return Infinity;
  return (now.getTime() - d.getTime()) / (30.44 * 24 * 3600 * 1000);
};
const uk = (iso: string | null) => (iso ? formatUkDate(parseLooseDate(iso)) : "");

/* --------------------------------- lookup --------------------------------- */

export async function lookupCorporateFootprint(get: ChGet, query: { company: string; person: string }, now = new Date()): Promise<CorporateFootprint | null> {
  const search = obj(await get(`/search/companies?q=${encodeURIComponent(query.company)}&items_per_page=10`));
  const items = arr(search.items);
  if (!items.length) return null;
  const want = normaliseCompanyName(query.company);
  const scored = items
    .map((it, i) => {
      const n = normaliseCompanyName(str(it.title) ?? "");
      const exact = n === want;
      const starts = n.startsWith(want) || want.startsWith(n);
      const active = str(it.company_status) === "active";
      return { it, score: (exact ? 100 : starts ? 40 : 0) + (active ? 10 : 0) - i };
    })
    .sort((a, b) => b.score - a.score);
  const best = scored[0]!;
  if (best.score < 30) return null; // nothing that looks like the right company
  const number = str(best.it.company_number);
  if (!number) return null;

  const [profileRaw, officersRaw, filingsRaw, chargesRaw, pscRaw] = await Promise.all([
    get(`/company/${number}`),
    get(`/company/${number}/officers?items_per_page=100`),
    get(`/company/${number}/filing-history?items_per_page=25`),
    get(`/company/${number}/charges?items_per_page=10`),
    get(`/company/${number}/persons-with-significant-control?items_per_page=25`),
  ]);
  const profile = obj(profileRaw);
  const companyUrl = `${CH_WEB}/company/${number}`;
  const signals: CorporateFootprint["signals"] = [];
  const notes: string[] = [];

  /* company */
  const status = str(profile.company_status) ?? str(best.it.company_status);
  const office = obj(profile.registered_office_address);
  const sicCodes = (Array.isArray(profile.sic_codes) ? (profile.sic_codes as unknown[]) : []).map(String);
  const company: CorporateFootprint["company"] = {
    name: titleCase(str(profile.company_name) ?? str(best.it.title) ?? query.company),
    number,
    status: status ? humanise(status) : null,
    incorporatedOn: str(profile.date_of_creation),
    city: str(office.locality) ? titleCase(str(office.locality)!) : null,
    sic: sicCodes.map((code) => ({ code, label: SIC_LABELS[code] ?? null })),
    url: companyUrl,
  };

  if (status && status !== "active") signals.push({ label: `Company is ${humanise(status).toLowerCase()}`, detail: "Check before pitching: the company may not be trading.", date: str(profile.date_of_cessation), tone: "watch", url: companyUrl });
  if (profile.has_insolvency_history === true) signals.push({ label: "Insolvency history on file", detail: "Tread carefully on budget conversations.", date: null, tone: "watch", url: `${companyUrl}/insolvency` });

  const accounts = obj(profile.accounts);
  const nextAcc = obj(accounts.next_accounts);
  if (accounts.overdue === true || nextAcc.overdue === true)
    signals.push({ label: "Accounts overdue", detail: `Were due ${uk(str(accounts.next_due) ?? str(nextAcc.due_on))}. Can signal cash or admin strain.`, date: str(accounts.next_due), tone: "watch", url: `${companyUrl}/filing-history` });
  const conf = obj(profile.confirmation_statement);
  if (conf.overdue === true) signals.push({ label: "Confirmation statement overdue", detail: `Was due ${uk(str(conf.next_due))}.`, date: str(conf.next_due), tone: "watch", url: `${companyUrl}/filing-history` });

  /* filings */
  const filings = arr(obj(filingsRaw).items);
  const latest = (cat: string) => filings.find((f) => str(f.category) === cat);
  const cs = latest("confirmation-statement");
  if (cs && monthsAgo(str(cs.date), now) <= 12) signals.push({ label: "Confirmation statement filed", detail: "Company details are up to date at Companies House.", date: str(cs.date), tone: "neutral", url: `${companyUrl}/filing-history` });
  const acc = latest("accounts");
  if (acc) {
    const madeUp = str(obj(acc.description_values).made_up_date);
    signals.push({ label: "Latest accounts filed", detail: madeUp ? `Made up to ${uk(madeUp)}.` : "Most recent annual accounts on file.", date: str(acc.date), tone: "neutral", url: `${companyUrl}/filing-history` });
  }
  const allotment = filings.find((f) => str(f.category) === "capital" && /SH01|allotment/i.test(`${str(f.type) ?? ""} ${str(f.description) ?? ""}`));
  if (allotment && monthsAgo(str(allotment.date), now) <= 12)
    signals.push({ label: "New shares allotted", detail: "A share allotment (SH01) often follows a funding round.", date: str(allotment.date), tone: "positive", url: `${companyUrl}/filing-history` });

  /* charges */
  const charges = arr(obj(chargesRaw).items).filter((c) => str(c.status) === "outstanding");
  const recentCharge = charges.find((c) => monthsAgo(str(c.created_on), now) <= 24);
  if (recentCharge) {
    const lender = str(arr(recentCharge.persons_entitled)[0]?.name);
    signals.push({ label: "New charge registered", detail: `Secured lending${lender ? ` from ${titleCase(lender)}` : ""}: debt funding or a facility. ${charges.length} outstanding in total.`, date: str(recentCharge.created_on), tone: "neutral", url: `${companyUrl}/charges` });
  }

  /* officers */
  const officers = arr(obj(officersRaw).items);
  const recentAppts = officers.filter((o) => !str(o.resigned_on) && monthsAgo(str(o.appointed_on), now) <= 12 && !officerMatches(str(o.name) ?? "", query.person));
  if (recentAppts.length)
    signals.push({
      label: `${recentAppts.length} new officer${recentAppts.length > 1 ? "s" : ""} in the last year`,
      detail: recentAppts.slice(0, 3).map((o) => `${titleCase(str(o.name) ?? "")} (${humanise(str(o.officer_role) ?? "officer").toLowerCase()})`).join("; ") + ". Leadership change can reopen buying decisions.",
      date: str(recentAppts[0]!.appointed_on),
      tone: "positive",
      url: `${companyUrl}/officers`,
    });
  const recentExits = officers.filter((o) => str(o.resigned_on) && monthsAgo(str(o.resigned_on), now) <= 12);
  if (recentExits.length) signals.push({ label: `${recentExits.length} officer${recentExits.length > 1 ? "s" : ""} resigned in the last year`, detail: "Worth knowing before you mention the leadership team.", date: str(recentExits[0]!.resigned_on), tone: "watch", url: `${companyUrl}/officers` });

  const match = officers.filter((o) => officerMatches(str(o.name) ?? "", query.person)).sort((a, b) => Number(Boolean(str(a.resigned_on))) - Number(Boolean(str(b.resigned_on))))[0];
  const psc = arr(obj(pscRaw).items).find((p) => !str(p.ceased_on) && officerMatches(str(p.name) ?? "", query.person));

  let officer: CorporateFootprint["officer"] = null;
  if (match || psc) {
    const roles = [match && !str(match.resigned_on) ? humanise(str(match.officer_role) ?? "Officer") : null, match && str(match.resigned_on) ? `Former ${(str(match.officer_role) ?? "officer").replace(/-/g, " ")}` : null, psc ? "Person with significant control" : null].filter(Boolean);
    const apptPath = str(obj(obj(match?.links).officer).appointments);
    let otherActive: NonNullable<CorporateFootprint["officer"]>["otherActive"] = [];
    if (apptPath) {
      try {
        const appts = arr(obj(await get(`${apptPath}?items_per_page=50`)).items);
        otherActive = appts
          .filter((a) => !str(a.resigned_on) && str(obj(a.appointed_to).company_number) !== number && str(obj(a.appointed_to).company_status) !== "dissolved")
          .slice(0, 8)
          .map((a) => ({ company: titleCase(str(obj(a.appointed_to).company_name) ?? "Unknown company"), role: humanise(str(a.officer_role) ?? "officer"), appointedOn: str(a.appointed_on) }));
      } catch {
        notes.push("Couldn't load their other appointments.");
      }
    }
    officer = {
      name: titleCase(str(match?.name) ?? str(psc?.name) ?? query.person),
      role: roles.join(" · "),
      appointedOn: str(match?.appointed_on) ?? str(psc?.notified_on),
      isPsc: Boolean(psc),
      otherActive,
      url: apptPath ? `${CH_WEB}${apptPath}` : `${companyUrl}/officers`,
    };
  } else {
    notes.push(`${query.person} isn't listed as an officer or PSC of this company (normal for most employees).`);
  }

  return { source: "companies-house-api", company, officer, signals: signals.slice(0, 6), notes, retrievedAt: now.toISOString() };
}
