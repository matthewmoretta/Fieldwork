/**
 * B2B contact databases: pure response normalisers (client-safe, unit-tested).
 * The network calls live in lib/server/b2bFetch.ts.
 *
 * Every database is reduced to the same shape so the Overseer can vote on it:
 *   contacts: phones and emails, each with the company the database ties it to
 *             (mobiles follow the PERSON across jobs, so they carry no company),
 *             whether that's their CURRENT job, the line type, and any flags
 *   person:   what the database believes their current title, company and
 *             domain are, plus previous employers (evidence for overrides)
 */

export const DATABASES = ["Apollo", "Prospeo", "Hunter", "Lusha"] as const;
export type Database = (typeof DATABASES)[number];

export type DbContact = {
  type: "phone" | "email";
  raw: string;
  label: "mobile" | "direct" | "office" | "work" | "personal" | "unknown";
  company: string | null; // the company this contact belongs to, per the database
  current: boolean | null; // true = current employer, false = previous, null = unknown
  verification: "valid" | "invalid" | "accept_all" | "unknown" | null;
  doNotCall: boolean;
};

export type DbPerson = {
  title: string | null;
  company: string | null;
  domain: string | null;
  location: string | null;
  previousCompanies: string[];
};

export type DbResult = {
  source: Database;
  status: "ok" | "no-match" | "not-configured" | "error" | "skipped";
  message: string;
  contacts: DbContact[];
  person: DbPerson | null;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as unknown[]).map(obj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const masked = (s: string | null) => !s || /\*{2,}/.test(s); // Prospeo masks unrevealed values

export function domainFrom(urlOrDomain: string | null | undefined): string | null {
  if (!urlOrDomain) return null;
  const s = urlOrDomain.trim().toLowerCase();
  try {
    return new URL(s.includes("://") ? s : `https://${s}`).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

const empty = (source: Database, status: DbResult["status"], message: string): DbResult => ({ source, status, message, contacts: [], person: null });

/* --------------------------------- Apollo --------------------------------- */

/**
 * POST /api/v1/people/match. Phone reveals arrive later by webhook (which a
 * serverless request can't wait for), so from Apollo we take the work email,
 * any phone numbers already on the record, the company's main line and the
 * employment history.
 */
export function normaliseApollo(json: unknown): DbResult {
  const person = obj(obj(json).person);
  if (!Object.keys(person).length) return empty("Apollo", "no-match", "No matching person.");
  const org = obj(person.organization);
  const history = arr(person.employment_history);
  const current = history.find((h) => h.current === true);
  const company = str(org.name) ?? str(current?.organization_name);
  const domain = domainFrom(str(org.primary_domain) ?? str(org.website_url));
  const contacts: DbContact[] = [];
  const email = str(person.email);
  const status = str(person.email_status);
  if (email && !/email_not_unlocked|domain\.com$/i.test(email)) {
    contacts.push({ type: "email", raw: email, label: "work", company, current: true, verification: status === "verified" ? "valid" : status === "invalid" ? "invalid" : "unknown", doNotCall: false });
  }
  for (const p of arr(person.phone_numbers)) {
    const raw = str(p.sanitized_number) ?? str(p.raw_number);
    if (!raw) continue;
    const t = (str(p.type) ?? "").toLowerCase();
    const label = t.includes("mobile") ? "mobile" : t.includes("work_direct") || t.includes("direct") ? "direct" : t.includes("hq") || t.includes("work") ? "office" : "unknown";
    contacts.push({ type: "phone", raw, label, company: label === "mobile" ? null : company, current: null, verification: null, doNotCall: false });
  }
  const orgPhone = str(obj(org.primary_phone).sanitized_number) ?? str(org.phone);
  if (orgPhone) contacts.push({ type: "phone", raw: orgPhone, label: "office", company, current: true, verification: null, doNotCall: false });
  return {
    source: "Apollo",
    status: "ok",
    message: contacts.length ? `${contacts.length} contact${contacts.length > 1 ? "s" : ""}` : "Matched, but no contacts revealed",
    contacts,
    person: {
      title: str(person.title),
      company,
      domain,
      location: [str(person.city), str(person.country)].filter(Boolean).join(", ") || null,
      previousCompanies: history.filter((h) => h.current !== true).map((h) => str(h.organization_name)).filter((x): x is string => Boolean(x)),
    },
  };
}

/* -------------------------------- Prospeo --------------------------------- */

/** POST https://api.prospeo.io/enrich-person (X-KEY). Masked values (not revealed) are ignored. */
export function normaliseProspeo(json: unknown): DbResult {
  const root = obj(json);
  if (root.error === true) {
    const code = str(root.error_code) ?? "ERROR";
    return empty("Prospeo", code === "NO_MATCH" ? "no-match" : "error", code === "NO_MATCH" ? "No matching person." : code.replace(/_/g, " ").toLowerCase());
  }
  const person = obj(root.person);
  const company = obj(root.company);
  const jobs = arr(person.job_history);
  const currentName = str(company.name) ?? str(jobs.find((j) => j.current === true)?.company_name);
  const contacts: DbContact[] = [];
  const email = obj(person.email);
  const e = str(email.email);
  if (e && !masked(e) && email.revealed !== false) {
    const st = (str(email.status) ?? "").toUpperCase();
    contacts.push({ type: "email", raw: e, label: "work", company: currentName, current: true, verification: st === "VERIFIED" ? "valid" : st === "INVALID" ? "invalid" : st.includes("CATCH") || st.includes("ACCEPT") ? "accept_all" : "unknown", doNotCall: false });
  }
  const mobile = obj(person.mobile);
  const m = str(mobile.mobile_international) ?? str(mobile.mobile);
  if (m && !masked(m) && mobile.revealed !== false) contacts.push({ type: "phone", raw: m, label: "mobile", company: null, current: null, verification: (str(mobile.status) ?? "").toUpperCase() === "VERIFIED" ? "valid" : "unknown", doNotCall: false });
  return {
    source: "Prospeo",
    status: "ok",
    message: contacts.length ? `${contacts.length} contact${contacts.length > 1 ? "s" : ""}` : "Matched, but nothing revealed",
    contacts,
    person: {
      title: str(person.current_job_title),
      company: currentName,
      domain: domainFrom(str(company.domain) ?? str(company.website)),
      location: str(obj(person.location).country) ?? null,
      previousCompanies: jobs.filter((j) => j.current !== true).map((j) => str(j.company_name)).filter((x): x is string => Boolean(x)),
    },
  };
}

/* --------------------------------- Hunter --------------------------------- */

/** GET https://api.hunter.io/v2/email-finder: one likely work email for a name and domain. */
export function normaliseHunter(json: unknown): DbResult {
  const data = obj(obj(json).data);
  const email = str(data.email);
  if (!email) return empty("Hunter", "no-match", "No email found for that name and domain.");
  const v = (str(obj(data.verification).status) ?? "").toLowerCase();
  const contacts: DbContact[] = [
    { type: "email", raw: email, label: "work", company: str(data.company), current: true, verification: v === "valid" ? "valid" : v === "invalid" ? "invalid" : v === "accept_all" ? "accept_all" : "unknown", doNotCall: false },
  ];
  const phone = str(data.phone_number);
  if (phone) contacts.push({ type: "phone", raw: phone, label: "unknown", company: str(data.company), current: true, verification: null, doNotCall: false });
  return { source: "Hunter", status: "ok", message: `Found (score ${typeof data.score === "number" ? data.score : "?"})`, contacts, person: { title: str(data.position), company: str(data.company), domain: domainFrom(str(data.domain)), location: null, previousCompanies: [] } };
}

/** GET https://api.hunter.io/v2/email-verifier: deliverability for one address. */
export function normaliseHunterVerifier(json: unknown): { email: string; status: "valid" | "invalid" | "accept_all" | "webmail" | "disposable" | "unknown" } | null {
  const data = obj(obj(json).data);
  const email = str(data.email);
  if (!email) return null;
  const s = (str(data.status) ?? "unknown").toLowerCase();
  const status = (["valid", "invalid", "accept_all", "webmail", "disposable"].includes(s) ? s : "unknown") as "valid" | "invalid" | "accept_all" | "webmail" | "disposable" | "unknown";
  return { email: email.toLowerCase(), status };
}

/* --------------------------------- Lusha ---------------------------------- */

/**
 * GET https://api.lusha.com/v2/person (api_key header). Lusha flags numbers on
 * do-not-call registers (doNotCall); Fieldwork carries that flag through and
 * demotes the number.
 */
export function normaliseLusha(json: unknown): DbResult {
  const root = obj(json);
  const contact = obj(root.contact);
  const err = contact.error ?? root.error;
  const data = obj(contact.data ?? root.data);
  if (!Object.keys(data).length) {
    const msg = str(obj(err).message) ?? (typeof err === "string" ? err : null);
    return empty("Lusha", msg ? "error" : "no-match", msg ?? "No matching person.");
  }
  const company = obj(data.company);
  const companyName = str(company.name) ?? str(data.companyName);
  const contacts: DbContact[] = [];
  for (const e of arr(data.emailAddresses)) {
    const email = str(e.email);
    if (!email) continue;
    const t = (str(e.emailType) ?? "").toLowerCase();
    const conf = (str(e.emailConfidence) ?? "").toUpperCase();
    contacts.push({ type: "email", raw: email, label: t === "personal" ? "personal" : "work", company: companyName, current: t === "personal" ? null : true, verification: conf.startsWith("A") ? "valid" : "unknown", doNotCall: false });
  }
  for (const p of arr(data.phoneNumbers)) {
    const number = str(p.number);
    if (!number) continue;
    const t = (str(p.phoneType) ?? "").toLowerCase();
    const label = t === "mobile" ? "mobile" : t === "direct" ? "direct" : t === "phone" || t === "office" ? "office" : "unknown";
    contacts.push({ type: "phone", raw: number, label, company: label === "mobile" ? null : companyName, current: null, verification: null, doNotCall: p.doNotCall === true });
  }
  return {
    source: "Lusha",
    status: "ok",
    message: contacts.length ? `${contacts.length} contact${contacts.length > 1 ? "s" : ""}` : "Matched, but nothing revealed",
    contacts,
    person: { title: str(data.jobTitle), company: companyName, domain: domainFrom(str(company.domain) ?? str(company.fqdn)), location: str(obj(data.location).country) ?? null, previousCompanies: [] },
  };
}
