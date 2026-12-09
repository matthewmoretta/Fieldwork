import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import endTurn from "./fixtures/research-sdr-end-turn.json";
import { guessCompany, lookupCorporateFootprint, makeChGet, normaliseCompanyName, officerMatches, type ChGet } from "@/lib/server/companiesHouse";
import { researchProspect, wantsCompaniesHouse } from "@/lib/server/research";
import { createDeadline } from "@/lib/server/anthropic";
import { buildDossier } from "@/lib/research/build";
import { ProspectInputSchema, SdrModelOutputSchema } from "@/lib/schema";
import { concatText, extractOutermostJson, type LooseBlock } from "@/lib/research/parse";

const NOW = new Date("2026-12-09T12:00:00Z");

/** Canned responses shaped like the real Companies House API. */
const API: Record<string, unknown> = {
  "/search/companies?q=Halden%20Analytics&items_per_page=10": {
    items: [
      { title: "HALDEN ANALYTICS HOLDINGS LIMITED", company_number: "FW000002", company_status: "dissolved" },
      { title: "HALDEN ANALYTICS LTD", company_number: "FW104233", company_status: "active" },
    ],
  },
  "/company/FW104233": {
    company_name: "HALDEN ANALYTICS LTD",
    company_status: "active",
    date_of_creation: "2018-04-11",
    registered_office_address: { address_line_1: "1 Example Street", locality: "MANCHESTER", postal_code: "M1 1AA" },
    sic_codes: ["62012", "99999"],
    accounts: { overdue: false, next_due: "2027-01-31" },
    confirmation_statement: { overdue: false },
  },
  "/company/FW104233/officers?items_per_page=100": {
    items: [
      { name: "NATARAJAN-HALE, Priya", officer_role: "director", appointed_on: "2025-02-03", date_of_birth: { month: 3, year: 1984 }, nationality: "British", address: { premises: "SECRET" }, links: { officer: { appointments: "/officers/OFF42/appointments" } } },
      { name: "MARSH, Elena Jane", officer_role: "director", appointed_on: "2026-10-01" },
      { name: "OLDHAM, Peter", officer_role: "director", appointed_on: "2018-04-11", resigned_on: "2026-07-30" },
    ],
  },
  "/company/FW104233/filing-history?items_per_page=25": {
    items: [
      { category: "capital", type: "SH01", description: "capital-allotment-shares", date: "2026-09-22" },
      { category: "confirmation-statement", type: "CS01", date: "2026-04-15" },
      { category: "accounts", type: "AA", date: "2026-01-20", description_values: { made_up_date: "2025-04-30" } },
    ],
  },
  "/company/FW104233/charges?items_per_page=10": { items: [{ status: "outstanding", created_on: "2026-03-01", persons_entitled: [{ name: "NORTHERN GROWTH BANK PLC" }] }] },
  "/company/FW104233/persons-with-significant-control?items_per_page=25": { items: [{ name: "Mr Thomas Achterberg", notified_on: "2018-04-11" }] },
  "/officers/OFF42/appointments?items_per_page=50": {
    items: [
      { appointed_to: { company_name: "HALDEN ANALYTICS LTD", company_number: "FW104233", company_status: "active" }, officer_role: "director", appointed_on: "2025-02-03" },
      { appointed_to: { company_name: "NORTHERN SRE COLLECTIVE CIC", company_number: "FW200001", company_status: "active" }, officer_role: "director", appointed_on: "2023-06-14" },
      { appointed_to: { company_name: "OLD VENTURE LTD", company_number: "FW200002", company_status: "dissolved" }, officer_role: "director", appointed_on: "2015-01-01" },
      { appointed_to: { company_name: "FERNBROOK PAYMENTS LTD", company_number: "FW200003", company_status: "active" }, officer_role: "secretary", appointed_on: "2019-01-01", resigned_on: "2024-12-31" },
    ],
  },
};
const fakeGet = (overrides: Record<string, unknown> = {}): ChGet & { calls: string[] } => {
  const calls: string[] = [];
  const fn = (async (path: string) => {
    calls.push(path);
    const all = { ...API, ...overrides };
    return path in all ? all[path] : null;
  }) as ChGet & { calls: string[] };
  fn.calls = calls;
  return fn;
};

describe("Companies House helpers", () => {
  it("guesses the company from Role / company", () => {
    expect(guessCompany("VP Engineering, Halden Analytics")).toBe("Halden Analytics");
    expect(guessCompany("Finance Director at Corve & Tamar Foods")).toBe("Corve & Tamar Foods");
    expect(guessCompany("Head of Platform @ Quillstone")).toBe("Quillstone");
    expect(guessCompany("Finance Director")).toBeNull();
    expect(guessCompany("Halden Analytics")).toBe("Halden Analytics");
  });
  it("matches company names regardless of suffix and punctuation", () => {
    expect(normaliseCompanyName("HALDEN ANALYTICS LTD")).toBe(normaliseCompanyName("Halden Analytics Limited"));
    expect(normaliseCompanyName("Corve & Tamar Foods Ltd")).toBe("corve and tamar foods");
  });
  it("matches officer and PSC name formats", () => {
    expect(officerMatches("NATARAJAN-HALE, Priya", "Priya Natarajan-Hale")).toBe(true);
    expect(officerMatches("NATARAJANHALE, Priya Anne", "Priya Natarajan-Hale")).toBe(true);
    expect(officerMatches("Mr Marcus James Penhallow", "Marcus Penhallow")).toBe(true);
    expect(officerMatches("PENHALLOW, M", "Marcus Penhallow")).toBe(true);
    expect(officerMatches("PENHALLOW, Sarah", "Marcus Penhallow")).toBe(false);
    expect(officerMatches("SMITH, Priya", "Priya Natarajan-Hale")).toBe(false);
  });
  it("only checks senior alumni in telethon mode", () => {
    const p = (o: Record<string, string>) => ProspectInputSchema.parse({ mode: "telethon", fullName: "Jo Bloggs", ...o });
    expect(wantsCompaniesHouse(p({ gradYear: "2023", roleCompany: "Analyst, Larchmere" }), NOW)).toBe(false);
    expect(wantsCompaniesHouse(p({ gradYear: "2004", roleCompany: "Finance Director, Corve & Tamar Foods" }), NOW)).toBe(true);
    expect(wantsCompaniesHouse(p({ gradYear: "2020", roleCompany: "Founder, Tiny Ltd" }), NOW)).toBe(true);
  });
});

describe("lookupCorporateFootprint (mocked API)", () => {
  it("picks the active exact match and builds the card", async () => {
    const r = await lookupCorporateFootprint(fakeGet(), { company: "Halden Analytics", person: "Priya Natarajan-Hale" }, NOW);
    expect(r!.company).toMatchObject({ name: "Halden Analytics Ltd", number: "FW104233", status: "Active", incorporatedOn: "2018-04-11", city: "Manchester" });
    expect(r!.company!.sic).toEqual([
      { code: "62012", label: "Business and domestic software development" },
      { code: "99999", label: null },
    ]);
    expect(r!.company!.url).toBe("https://find-and-update.company-information.service.gov.uk/company/FW104233");
  });

  it("finds the prospect's appointment and only their OTHER ACTIVE directorships", async () => {
    const r = await lookupCorporateFootprint(fakeGet(), { company: "Halden Analytics", person: "Priya Natarajan-Hale" }, NOW);
    expect(r!.officer).toMatchObject({ name: "Natarajan-Hale, Priya", role: "Director", appointedOn: "2025-02-03", isPsc: false });
    expect(r!.officer!.otherActive).toEqual([{ company: "Northern Sre Collective Cic", role: "Director", appointedOn: "2023-06-14" }]);
  });

  it("raises funding, leadership and debt signals", async () => {
    const r = await lookupCorporateFootprint(fakeGet(), { company: "Halden Analytics", person: "Priya Natarajan-Hale" }, NOW);
    const labels = r!.signals.map((s) => s.label);
    expect(labels).toContain("New shares allotted");
    expect(labels).toContain("1 new officer in the last year");
    expect(labels).toContain("1 officer resigned in the last year");
    expect(labels).toContain("New charge registered");
    expect(r!.signals.find((s) => s.label === "New charge registered")!.detail).toContain("Northern Growth Bank Plc");
  });

  it("never carries date of birth, nationality or home address", async () => {
    const r = await lookupCorporateFootprint(fakeGet(), { company: "Halden Analytics", person: "Priya Natarajan-Hale" }, NOW);
    const json = JSON.stringify(r);
    expect(json).not.toMatch(/1984|British|SECRET|M1 1AA|Example Street/);
  });

  it("flags overdue accounts and a dissolved company", async () => {
    const r = await lookupCorporateFootprint(
      fakeGet({
        "/company/FW104233": { company_name: "HALDEN ANALYTICS LTD", company_status: "liquidation", accounts: { overdue: true, next_due: "2026-10-31" } },
      }),
      { company: "Halden Analytics", person: "Nobody Here" },
      NOW,
    );
    expect(r!.signals.filter((s) => s.tone === "watch").map((s) => s.label)).toEqual(expect.arrayContaining(["Company is liquidation", "Accounts overdue"]));
    expect(r!.officer).toBeNull();
    expect(r!.notes[0]).toMatch(/isn't listed as an officer/);
  });

  it("returns null when nothing plausible matches", async () => {
    const get = fakeGet({ "/search/companies?q=Quillstone&items_per_page=10": { items: [{ title: "TOTALLY DIFFERENT LTD", company_number: "X1" }] } });
    expect(await lookupCorporateFootprint(get, { company: "Quillstone", person: "Tom" }, NOW)).toBeNull();
  });
});

describe("Companies House HTTP client", () => {
  it("uses HTTP Basic with the key as username and maps errors", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init!.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("abc123key:").toString("base64")}`);
      return new Response("{}", { status: 401 });
    });
    const get = makeChGet("abc123key", 1000, fetchImpl as unknown as typeof fetch);
    await expect(get("/company/1")).rejects.toMatchObject({ code: "invalid_key" });
    const get404 = makeChGet("k", 1000, (async () => new Response("", { status: 404 })) as unknown as typeof fetch);
    expect(await get404("/company/x")).toBeNull();
    const get429 = makeChGet("k", 1000, (async () => new Response("", { status: 429 })) as unknown as typeof fetch);
    await expect(get429("/x")).rejects.toMatchObject({ code: "rate_limited" });
  });
});

/* -------------------------- research integration -------------------------- */

const fakeClient = (responses: unknown[]) => {
  const create = vi.fn(async () => responses.shift());
  return { client: { messages: { create } } as unknown as Anthropic, create };
};
const sdr = ProspectInputSchema.parse({ mode: "sdr", fullName: "Priya Natarajan-Hale", roleCompany: "VP Engineering, Halden Analytics" });

describe("research with Companies House", () => {
  it("looks up Companies House first, gives the model the facts, and attaches the card", async () => {
    const { client, create } = fakeClient([structuredClone(endTurn)]);
    const d = await researchProspect({ client, model: "m", deadline: createDeadline(), chGet: fakeGet() }, sdr);
    const sent = JSON.stringify((create.mock.calls[0] as unknown[])[0]);
    expect(sent).toContain("<companies_house>");
    expect(sent).toContain("FW104233");
    expect(d.corporate?.source).toBe("companies-house-api");
    expect(d.corporate?.officer?.role).toBe("Director");
  });

  it("carries on without Companies House if it fails", async () => {
    const { client } = fakeClient([structuredClone(endTurn)]);
    const broken: ChGet = async () => {
      throw new Error("down");
    };
    const d = await researchProspect({ client, model: "m", deadline: createDeadline(), chGet: broken }, sdr);
    expect(d.corporate).toBeNull();
    expect(d.meta.notes.join(" ")).toMatch(/Companies House lookup failed/);
  });

  it("without a key, asks the model for a site: search instead", async () => {
    const { client, create } = fakeClient([structuredClone(endTurn)]);
    await researchProspect({ client, model: "m", deadline: createDeadline() }, sdr);
    const params = (create.mock.calls[0] as unknown[])[0] as { system: string; messages: { content: string }[] };
    expect(params.system).toContain("site:find-and-update.company-information.service.gov.uk");
    expect(params.messages[0]!.content).not.toContain("<companies_house>");
  });
});

describe("verification of v2 web findings", () => {
  const base = SdrModelOutputSchema.parse(extractOutermostJson(concatText(endTurn.content as unknown as LooseBlock[])));
  const ctx = { mode: "sdr" as const, model: "m", searchSources: [
    { url: "https://find-and-update.company-information.service.gov.uk/company/FW104233", title: "HALDEN", pageAge: null },
    { url: "https://pagerdiaries.example/episodes/41", title: "Ep 41", pageAge: "August 14, 2026" },
  ], citationUrls: [], pastedText: "", searchCount: 2, truncatedInput: null, repaired: false, emailRegenerated: false, now: NOW };

  it("keeps verified footprint links and drops invented ones", () => {
    const d = buildDossier({ ...base, footprint: [
      { category: "Podcast & video", title: "Ep 41", detail: "", sourceUrl: "https://pagerdiaries.example/episodes/41", sourceDate: null },
      { category: "Own writing & code", title: "Made-up blog", detail: "", sourceUrl: "https://invented.example/post", sourceDate: null },
    ] }, ctx);
    expect(d.footprint.map((f) => f.title)).toEqual(["Ep 41"]);
    expect(d.footprint[0]!.sourceDate).toBe("August 14, 2026");
    expect(d.meta.notes.join(" ")).toMatch(/1 footprint link couldn't be verified/);
  });

  it("builds the corporate card from verified site: results, dropping unverified signals", () => {
    const d = buildDossier({ ...base, corporate: {
      companyName: "Halden Analytics Ltd", companyNumber: "FW104233", status: "Active", incorporatedOn: "2018-04-11", city: "Manchester",
      sicCodes: ["62012 - Business and domestic software development"], sourceUrl: "https://find-and-update.company-information.service.gov.uk/company/FW104233",
      officerRole: "Director", officerAppointedOn: "2025-02-03", otherDirectorships: [],
      signals: [
        { label: "Real", detail: "", date: null, sourceUrl: "https://find-and-update.company-information.service.gov.uk/company/FW104233" },
        { label: "Invented", detail: "", date: null, sourceUrl: "https://find-and-update.company-information.service.gov.uk/company/FAKE" },
      ],
    } }, ctx);
    expect(d.corporate?.source).toBe("web-search");
    expect(d.corporate?.company?.sic).toEqual([{ code: "62012", label: "Business and domestic software development" }]);
    expect(d.corporate?.signals.map((s) => s.label)).toEqual(["Real"]);
  });

  it("refuses a corporate block whose own link wasn't in the results", () => {
    const d = buildDossier({ ...base, corporate: { companyName: "X", companyNumber: "", status: "", incorporatedOn: "", city: "", sicCodes: [], sourceUrl: "https://find-and-update.company-information.service.gov.uk/company/NOPE", officerRole: "", officerAppointedOn: "", otherDirectorships: [], signals: [] } }, ctx);
    expect(d.corporate).toBeNull();
  });
});
