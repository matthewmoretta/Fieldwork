import "server-only";
import { DATABASES, normaliseApollo, normaliseHunter, normaliseHunterVerifier, normaliseLusha, normaliseProspeo, type Database, type DbResult } from "@/lib/b2b";

/**
 * Network calls to the B2B contact databases. Each call has its own timeout,
 * and they run together under Promise.allSettled: a slow, unconfigured or
 * failing database never breaks the lookup. Keys come from the browser's
 * Settings (headers) or .env.local, and are never logged.
 */

export type DbKeys = Partial<Record<Database, string>>;

export function resolveDbKeys(req: Request): DbKeys {
  const h = (k: string) => req.headers.get(k)?.trim() || "";
  const env = (k: string) => process.env[k]?.trim() || "";
  const keys: DbKeys = {};
  const pairs: [Database, string, string][] = [
    ["Apollo", "x-apollo-key", "APOLLO_API_KEY"],
    ["Prospeo", "x-prospeo-key", "PROSPEO_API_KEY"],
    ["Hunter", "x-hunter-key", "HUNTER_API_KEY"],
    ["Lusha", "x-lusha-key", "LUSHA_API_KEY"],
  ];
  for (const [db, header, envName] of pairs) {
    const v = h(header) || env(envName);
    if (v) keys[db] = v;
  }
  return keys;
}

export type PersonQuery = { firstName: string; lastName: string; fullName: string; company: string | null; domain: string | null; linkedinUrl: string | null };

export function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/);
  return { firstName: parts[0] ?? "", lastName: parts.length > 1 ? parts[parts.length - 1]! : "" };
}

async function call(url: string, init: RequestInit, timeoutMs: number): Promise<{ status: number; json: unknown }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json };
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("timed out");
    throw new Error("couldn't connect");
  } finally {
    clearTimeout(t);
  }
}

function httpProblem(db: Database, status: number, json: unknown): DbResult | null {
  if (status >= 200 && status < 300) return null;
  const code = (json as { error_code?: string })?.error_code;
  if (db === "Prospeo" && code === "NO_MATCH") return null; // normaliser reports it
  if (status === 404) return { source: db, status: "no-match", message: "No matching person.", contacts: [], person: null };
  const message =
    status === 401 || status === 403
      ? "Key rejected. Check it in Settings."
      : status === 402 || code === "INSUFFICIENT_CREDITS"
        ? "No credits left on this plan."
        : status === 429
          ? "Rate limit reached. Try again shortly."
          : `Error ${status}.`;
  return { source: db, status: "error", message, contacts: [], person: null };
}

export async function lookupDatabase(db: Database, key: string, q: PersonQuery, timeoutMs: number): Promise<DbResult> {
  if (db === "Apollo") {
    const body = { first_name: q.firstName, last_name: q.lastName, name: q.fullName, organization_name: q.company ?? undefined, domain: q.domain ?? undefined, linkedin_url: q.linkedinUrl ?? undefined, reveal_personal_emails: false, reveal_phone_number: false };
    const r = await call("https://api.apollo.io/api/v1/people/match", { method: "POST", headers: { "content-type": "application/json", "cache-control": "no-cache", "x-api-key": key }, body: JSON.stringify(body) }, timeoutMs);
    return httpProblem(db, r.status, r.json) ?? normaliseApollo(r.json);
  }
  if (db === "Prospeo") {
    const data: Record<string, string> = {};
    if (q.linkedinUrl) data.linkedin_url = q.linkedinUrl;
    if (q.firstName) data.first_name = q.firstName;
    if (q.lastName) data.last_name = q.lastName;
    if (q.domain) data.company_website = q.domain;
    else if (q.company) data.company_name = q.company;
    const r = await call("https://api.prospeo.io/enrich-person", { method: "POST", headers: { "content-type": "application/json", "x-key": key }, body: JSON.stringify({ data, enrich_mobile: true }) }, timeoutMs);
    return httpProblem(db, r.status, r.json) ?? normaliseProspeo(r.json);
  }
  if (db === "Hunter") {
    if (!q.domain && !q.company) return { source: db, status: "skipped", message: "Needs a company or domain.", contacts: [], person: null };
    const params = new URLSearchParams({ first_name: q.firstName, last_name: q.lastName });
    if (q.domain) params.set("domain", q.domain);
    else params.set("company", q.company!);
    const r = await call(`https://api.hunter.io/v2/email-finder?${params}`, { headers: { "x-api-key": key, accept: "application/json" } }, timeoutMs);
    return httpProblem(db, r.status, r.json) ?? normaliseHunter(r.json);
  }
  // Lusha
  const params = new URLSearchParams();
  if (q.linkedinUrl) params.set("linkedinUrl", q.linkedinUrl);
  else {
    params.set("firstName", q.firstName);
    params.set("lastName", q.lastName);
    if (q.domain) params.set("companyDomain", q.domain);
    else if (q.company) params.set("companyName", q.company);
  }
  const r = await call(`https://api.lusha.com/v2/person?${params}`, { headers: { api_key: key, accept: "application/json" } }, timeoutMs);
  return httpProblem(db, r.status, r.json) ?? normaliseLusha(r.json);
}

export type DbLookup = (db: Database, key: string, q: PersonQuery, timeoutMs: number) => Promise<DbResult>;

/** All configured databases at once; each failure becomes a status line, never an exception. */
export async function lookupAll(keys: DbKeys, q: PersonQuery, timeoutMs = 8_000, lookup: DbLookup = lookupDatabase): Promise<DbResult[]> {
  const settled = await Promise.allSettled(DATABASES.map((db) => (keys[db] ? lookup(db, keys[db]!, q, timeoutMs) : Promise.resolve<DbResult>({ source: db, status: "not-configured", message: "No key", contacts: [], person: null }))));
  return settled.map((s, i) => (s.status === "fulfilled" ? s.value : { source: DATABASES[i]!, status: "error" as const, message: s.reason instanceof Error ? s.reason.message : "failed", contacts: [], person: null }));
}

export async function hunterVerify(key: string, email: string, timeoutMs: number) {
  const r = await call(`https://api.hunter.io/v2/email-verifier?email=${encodeURIComponent(email)}`, { headers: { "x-api-key": key, accept: "application/json" } }, timeoutMs);
  if (r.status === 202) return null; // still verifying; don't wait
  return r.status === 200 ? normaliseHunterVerifier(r.json) : null;
}

/* ------------------------------- key tests -------------------------------- */

export type Service = Database | "Tavily" | "Exa" | "Brave" | "CompaniesHouse";

/** Free account or health endpoints where they exist; otherwise the cheapest possible real call. */
export async function testService(service: Service, key: string): Promise<{ ok: boolean; message: string }> {
  const t = 12_000;
  const verdict = (status: number, okMsg: string) =>
    status >= 200 && status < 300
      ? { ok: true, message: okMsg }
      : { ok: false, message: status === 401 || status === 403 ? "Key rejected." : status === 429 ? "Rate limit or quota reached." : status === 402 ? "No credits left." : `Unexpected response (${status}).` };
  try {
    switch (service) {
      case "Apollo": {
        const r = await call("https://api.apollo.io/v1/auth/health", { headers: { "x-api-key": key } }, t);
        const loggedIn = (r.json as { is_logged_in?: boolean })?.is_logged_in;
        return r.status === 200 && loggedIn !== false ? { ok: true, message: "Apollo key works." } : verdict(r.status === 200 ? 401 : r.status, "");
      }
      case "Hunter": {
        const r = await call("https://api.hunter.io/v2/account", { headers: { "x-api-key": key } }, t);
        return verdict(r.status, "Hunter key works (free account check).");
      }
      case "Prospeo": {
        const r = await call("https://api.prospeo.io/account-information", { method: "POST", headers: { "x-key": key, "content-type": "application/json" }, body: "{}" }, t);
        return verdict(r.status, "Prospeo key works (free account check).");
      }
      case "Lusha": {
        const r = await call("https://api.lusha.com/account/usage", { headers: { api_key: key } }, t);
        return verdict(r.status, "Lusha key works (free usage check).");
      }
      case "Tavily": {
        const r = await call("https://api.tavily.com/search", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ query: "Companies House", max_results: 1 }) }, t);
        return verdict(r.status, "Tavily key works (used 1 search).");
      }
      case "Exa": {
        const r = await call("https://api.exa.ai/search", { method: "POST", headers: { "content-type": "application/json", "x-api-key": key }, body: JSON.stringify({ query: "Companies House", numResults: 1 }) }, t);
        return verdict(r.status, "Exa key works (used 1 search).");
      }
      case "Brave": {
        const r = await call("https://api.search.brave.com/res/v1/web/search?q=Companies%20House&count=1", { headers: { accept: "application/json", "x-subscription-token": key } }, t);
        return verdict(r.status, "Brave key works (used 1 search).");
      }
      case "CompaniesHouse": {
        const r = await call("https://api.company-information.service.gov.uk/search/companies?q=test&items_per_page=1", { headers: { authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` } }, t);
        return verdict(r.status, "Companies House key works.");
      }
    }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? `Couldn't reach it: ${e.message}.` : "Couldn't reach it." };
  }
}
