import { describe, expect, it } from "vitest";
import { normaliseApollo, normaliseHunter, normaliseHunterVerifier, normaliseLusha, normaliseProspeo, type DbResult } from "@/lib/b2b";
import { applyAiVerdict, companySlug, deriveContext, domainMatchesCompany, maskedForAi, resolveContacts } from "@/lib/overseer";
import { lookupAll } from "@/lib/server/b2bFetch";

/* Realistic (shape-accurate) database responses for a fictional prospect. */
const APOLLO = {
  person: {
    name: "Priya Natarajan-Hale", title: "VP Engineering", email: "priya.nh@fernbrook-payments.example", email_status: "verified", city: "Manchester", country: "United Kingdom",
    organization: { name: "Halden Analytics", primary_domain: "halden-analytics.example", primary_phone: { sanitized_number: "+441614960000" } },
    phone_numbers: [{ raw_number: "+44 7700 900555", sanitized_number: "+447700900555", type: "mobile" }],
    employment_history: [
      { organization_name: "Halden Analytics", current: true, title: "VP Engineering" },
      { organization_name: "Fernbrook Payments", current: false, title: "Head of Platform" },
    ],
  },
};
const PROSPEO = {
  error: false, free_enrichment: false,
  person: {
    current_job_title: "VP Engineering",
    email: { status: "VERIFIED", revealed: true, email: "priya.nh@fernbrook-payments.example" },
    mobile: { status: "VERIFIED", revealed: true, mobile_international: "+44 7700 900123" },
    job_history: [{ company_name: "Halden Analytics", current: true }, { company_name: "Fernbrook Payments", current: false }],
  },
  company: { name: "Halden Analytics", domain: "halden-analytics.example" },
};
const PROSPEO_MASKED = { error: false, person: { email: { status: "VERIFIED", revealed: false, email: "p****@h****.com" }, mobile: { revealed: false, mobile: "+44 7***-****" } }, company: null };
const LUSHA = {
  contact: {
    error: null, isCreditCharged: true,
    data: {
      firstName: "Priya", lastName: "Natarajan-Hale", jobTitle: "VP Engineering",
      company: { name: "Fernbrook Payments", domain: "fernbrook-payments.example" },
      emailAddresses: [{ email: "priya.nh@fernbrook-payments.example", emailType: "work", emailConfidence: "A" }],
      phoneNumbers: [
        { number: "+447700900123", phoneType: "mobile", doNotCall: false },
        { number: "+447700900777", phoneType: "mobile", doNotCall: true },
      ],
    },
  },
};
const HUNTER = { data: { first_name: "Priya", last_name: "Natarajan-Hale", email: "priya@halden-analytics.example", score: 94, domain: "halden-analytics.example", company: "Halden Analytics", position: "VP Engineering", verification: { status: "valid" } } };

describe("database response normalisation", () => {
  it("Apollo: work email, mobile, company line, current and previous employers", () => {
    const r = normaliseApollo(APOLLO);
    expect(r.status).toBe("ok");
    expect(r.contacts.map((c) => [c.type, c.raw, c.label])).toEqual([
      ["email", "priya.nh@fernbrook-payments.example", "work"],
      ["phone", "+447700900555", "mobile"],
      ["phone", "+441614960000", "office"],
    ]);
    expect(r.person).toMatchObject({ company: "Halden Analytics", domain: "halden-analytics.example", previousCompanies: ["Fernbrook Payments"] });
    expect(normaliseApollo({ person: null }).status).toBe("no-match");
  });
  it("Prospeo: revealed values only; masked ones are ignored; error codes map", () => {
    expect(normaliseProspeo(PROSPEO).contacts.map((c) => c.raw)).toEqual(["priya.nh@fernbrook-payments.example", "+44 7700 900123"]);
    expect(normaliseProspeo(PROSPEO_MASKED).contacts).toEqual([]);
    expect(normaliseProspeo({ error: true, error_code: "NO_MATCH" }).status).toBe("no-match");
    expect(normaliseProspeo({ error: true, error_code: "INSUFFICIENT_CREDITS" })).toMatchObject({ status: "error", message: "insufficient credits" });
  });
  it("Lusha: carries the do-not-call flag through", () => {
    const r = normaliseLusha(LUSHA);
    expect(r.contacts.find((c) => c.raw === "+447700900777")!.doNotCall).toBe(true);
    expect(r.person!.company).toBe("Fernbrook Payments");
    expect(normaliseLusha({ contact: { error: { message: "Not found" }, data: null } })).toMatchObject({ status: "error" });
  });
  it("Hunter: finder and verifier", () => {
    expect(normaliseHunter(HUNTER).contacts[0]).toMatchObject({ raw: "priya@halden-analytics.example", verification: "valid", current: true });
    expect(normaliseHunter({ data: { email: null } }).status).toBe("no-match");
    expect(normaliseHunterVerifier({ data: { email: "X@Y.example", status: "accept_all" } })).toEqual({ email: "x@y.example", status: "accept_all" });
  });
});

describe("company and domain matching", () => {
  it("slugs and matches domains to companies", () => {
    expect(companySlug("Halden Analytics Ltd")).toBe("haldenanalytics");
    expect(domainMatchesCompany("halden-analytics.example", "Halden Analytics Ltd")).toBe(true);
    expect(domainMatchesCompany("fernbrook-payments.example", "Halden Analytics")).toBe(false);
    expect(domainMatchesCompany("halden.co.uk", "Halden Analytics")).toBe(true);
  });
});

const ctxFrom = (dbs: DbResult[]) => deriveContext({ company: "Halden Analytics" }, dbs);

describe("consensus voting", () => {
  it("counts independent providers, so Apollo's API and Apollo's extension are one vote", () => {
    const r = resolveContacts({
      paste: { text: "Apollo\nMobile: 07700 900555" },
      databases: [normaliseApollo(APOLLO)],
      context: { currentCompany: "Halden Analytics", currentDomain: null, previousCompanies: [], location: null },
    });
    const mob = r.contacts.find((c) => c.value === "+447700900555")!;
    expect(mob.providers).toEqual(["Apollo"]);
    expect(mob.evidence.map((e) => e.channel).sort()).toEqual(["database", "extension"]);
  });

  it("ranks a 3-source direct mobile above single-source numbers and the switchboard", () => {
    const dbs = [normaliseApollo(APOLLO), normaliseProspeo(PROSPEO), normaliseLusha(LUSHA)];
    const r = resolveContacts({ paste: { text: "Kaspr\nPhone: 07700 900123" }, databases: dbs, context: ctxFrom(dbs) });
    const top = r.contacts.find((c) => c.id === r.topPhoneId)!;
    expect(top.value).toBe("+447700900123");
    expect(top.providers.sort()).toEqual(["Kaspr", "Lusha", "Prospeo"]);
    expect(top.status).toBe("Direct Mobile");
    expect(r.reasoning.phone).toMatch(/^Confirmed by .*Kaspr.*Lusha.*Prospeo|^Confirmed by/);
    expect(r.contacts.find((c) => c.value === "+441614960000")!.status).toBe("Switchboard");
  });

  it("demotes do-not-call numbers below everything usable", () => {
    const dbs = [normaliseLusha(LUSHA)];
    const r = resolveContacts({ databases: dbs, context: ctxFrom(dbs) });
    const dnc = r.contacts.find((c) => c.value === "+447700900777")!;
    expect(dnc.status).toBe("Do not call");
    expect(dnc.flags).toContain("On a do-not-call register");
    expect(r.topPhoneId).toBe("phone:+447700900123");
  });

  it("puts generic inboxes and undeliverable addresses at the bottom", () => {
    const r = resolveContacts({
      paste: { text: "info@halden-analytics.example\njo@halden-analytics.example\njo@typo-domain.example" },
      mx: { "jo@halden-analytics.example": "valid", "jo@typo-domain.example": "no-domain" },
      context: { currentCompany: "Halden Analytics", currentDomain: "halden-analytics.example", previousCompanies: [], location: null },
    });
    expect(r.contacts.filter((c) => c.type === "email").map((c) => [c.value, c.status])).toEqual([
      ["jo@halden-analytics.example", "MX Verified"],
      ["info@halden-analytics.example", "Generic inbox"],
      ["jo@typo-domain.example", "Undeliverable"],
    ]);
  });

  it("labels catch-all domains from the verifier", () => {
    const r = resolveContacts({ paste: { text: "jo@acme.example" }, verifier: { "jo@acme.example": "accept_all" }, context: { currentCompany: "Acme", currentDomain: null, previousCompanies: [], location: null } });
    expect(r.contacts[0]!.status).toBe("Catch-all");
  });
});

describe("contextual evidence override", () => {
  const dbs = [normaliseApollo(APOLLO), normaliseProspeo(PROSPEO), normaliseLusha(LUSHA), normaliseHunter(HUNTER)];
  const r = resolveContacts({ databases: dbs, mx: { "priya@halden-analytics.example": "valid", "priya.nh@fernbrook-payments.example": "valid" }, context: ctxFrom(dbs) });

  it("derives current domain and previous employers from the databases", () => {
    expect(r.context).toMatchObject({ currentCompany: "Halden Analytics", currentDomain: "halden-analytics.example" });
    expect(r.context.previousCompanies).toContain("Fernbrook Payments");
  });

  it("promotes the single-source current-domain email over the 3-database majority tied to the previous job", () => {
    const top = r.contacts.find((c) => c.id === r.topEmailId)!;
    expect(top.value).toBe("priya@halden-analytics.example");
    expect(top.providers).toEqual(["Hunter"]);
    expect(top.override).toBe("Outlier selected: matches current employer domain (halden-analytics.example); the 3-source majority address is linked to their previous role at Fernbrook Payments.");
    const majority = r.contacts.find((c) => c.value === "priya.nh@fernbrook-payments.example")!;
    expect(majority.providers.sort()).toEqual(["Apollo", "Lusha", "Prospeo"]);
    expect(majority.flags).toContain("Linked to a previous employer");
    expect(r.contacts[0]!.id).toBe(top.id); // overrides sort to the top of the list
    expect(r.reasoning.email).toBe(top.override);
  });

  it("does NOT override when the majority is current: consensus wins", () => {
    const x = resolveContacts({
      paste: { text: "Apollo\njo@acme.example\nLusha\njo@acme.example\nKaspr\njoanne@acme.example" },
      context: { currentCompany: "Acme", currentDomain: "acme.example", previousCompanies: [], location: null },
    });
    expect(x.contacts.find((c) => c.id === x.topEmailId)!.value).toBe("jo@acme.example");
    expect(x.contacts.some((c) => c.override)).toBe(false);
  });

  it("overrides a majority address that won't deliver", () => {
    const x = resolveContacts({
      paste: { text: "Apollo\njo@old.example\nLusha\njo@old.example\nKaspr\njo@acme.example" },
      mx: { "jo@old.example": "no-domain", "jo@acme.example": "valid" },
      context: { currentCompany: "Acme", currentDomain: null, previousCompanies: [], location: null },
    });
    expect(x.contacts.find((c) => c.id === x.topEmailId)!.override).toMatch(/won't deliver/);
  });

  it("flags close, evidence-free rivals as a conflict for the AI", () => {
    const x = resolveContacts({ paste: { text: "Apollo\n07700 900111\nLusha\n07700 900222" }, context: { currentCompany: "Acme", currentDomain: null, previousCompanies: [], location: null } });
    expect(x.conflicts).toHaveLength(1);
    expect(x.conflicts[0]!.type).toBe("phone");
  });
});

describe("AI cross-check guardrails", () => {
  const base = resolveContacts({ paste: { text: "Apollo\n07700 900111\nLusha\n07700 900222\nKaspr\njo@acme.example" }, context: { currentCompany: "Acme", currentDomain: "acme.example", previousCompanies: [], location: "Leeds" } });
  const { candidates, ids } = maskedForAi(base);

  it("masks every candidate: no digits, no local parts", () => {
    const s = JSON.stringify(candidates);
    expect(s).not.toMatch(/900111|900222|jo@/);
    expect(s).toContain("UK mobile");
    expect(s).toContain("email at acme.example");
  });

  it("applies a valid pick as an Evidence Override with the AI's reason", () => {
    const second = [...ids.entries()].find(([, id]) => id === "phone:+447700900222")![0];
    const r = applyAiVerdict(base, { phone: { pick: second, reason: "Lusha ties this number to the current Leeds office." } }, ids);
    expect(r.topPhoneId).toBe("phone:+447700900222");
    expect(r.contacts[0]!.override).toBe("AI cross-check: Lusha ties this number to the current Leeds office.");
    expect(r.aiChecked).toBe(true);
  });

  it("ignores picks that aren't real candidates", () => {
    const r = applyAiVerdict(base, { phone: { pick: "P99", reason: "made up" }, email: { pick: "E7", reason: "nope" } }, ids);
    expect(r.topPhoneId).toBe(base.topPhoneId);
    expect(r.contacts.some((c) => c.override)).toBe(false);
  });
});

describe("database fan-out resilience", () => {
  it("one slow or broken database never breaks the lookup", async () => {
    const results = await lookupAll({ Apollo: "a", Lusha: "l", Hunter: "h" }, { firstName: "P", lastName: "N", fullName: "P N", company: "Acme", domain: null, linkedinUrl: null }, 50, async (db) => {
      if (db === "Apollo") throw new Error("timed out");
      if (db === "Lusha") return normaliseLusha(LUSHA);
      return normaliseHunter(HUNTER);
    });
    expect(results.map((r) => [r.source, r.status])).toEqual([
      ["Apollo", "error"],
      ["Prospeo", "not-configured"],
      ["Hunter", "ok"],
      ["Lusha", "ok"],
    ]);
  });
});

describe("demo Overseer story", () => {
  it("shows the Evidence Override end to end on the sample data", async () => {
    const { demoEnrichment } = await import("@/lib/fixtures/demoEnrichment");
    const { DEMO_FIXTURES } = await import("@/lib/fixtures/demo");
    const f = DEMO_FIXTURES.find((x) => x.input.fullName === "Priya Natarajan-Hale")!;
    const rec = { id: "r", mode: "sdr" as const, input: f.input, context: f.context, status: "Ready" as const, dossier: f.dossier, error: null, createdAt: "", updatedAt: "", source: "single" as const, attempts: 1, calls: [], edits: {} };

    const before = demoEnrichment(rec, false).result;
    const email0 = before.contacts.find((c) => c.id === before.topEmailId)!;
    expect(email0.value).toBe("priya@halden-analytics.example");
    expect(email0.override).toMatch(/matches current employer domain/);

    const after = demoEnrichment(rec, true);
    const email = after.result.contacts.find((c) => c.id === after.result.topEmailId)!;
    expect(email.value).toBe("priya@halden-analytics.example");
    expect(email.override).toBe("Outlier selected: matches current employer domain (halden-analytics.example); the 3-source majority address is linked to their previous role at Fernbrook Payments.");
    const phone = after.result.contacts.find((c) => c.id === after.result.topPhoneId)!;
    expect(phone.value).toBe("+447700900123");
    expect(phone.providers.sort()).toEqual(["Apollo", "Lusha", "Prospeo"]);
    expect(after.result.contacts.find((c) => c.value === "+447700900777")!.status).toBe("Do not call");
    expect(after.databases.map((d) => d.status)).toEqual(["ok", "ok", "ok", "ok"]);
  });
});

describe("Send to Fieldwork collector", () => {
  it("builds a bookmarklet that hands off via the URL fragment only", async () => {
    const { bookmarkletCode } = await import("@/lib/collector");
    const code = decodeURI(bookmarkletCode("https://fieldwork.example.co.uk"));
    expect(code.startsWith("javascript:(function(){")).toBe(true);
    expect(code).toContain('"https://fieldwork.example.co.uk"');
    expect(code).toContain("/#collect=");
    expect(code).toContain("slice(0,30000)");
    expect(code).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon/); // it never posts anything anywhere
  });
  it("reads the name and LinkedIn URL from what it sends", async () => {
    const { parseCollected } = await import("@/lib/collector");
    const c = parseCollected("Page title: (3) Priya Natarajan-Hale | LinkedIn\nSource page: https://www.linkedin.com/in/priya-nh/\n\n--- Extension panel ---\nLusha\nMobile: 07700 900123");
    expect(c).toMatchObject({ name: "Priya Natarajan-Hale", linkedinUrl: "https://www.linkedin.com/in/priya-nh/", source: "linkedin.com" });
    expect(parseCollected("Page title: Feed | LinkedIn\nSource page: https://www.linkedin.com/feed/").name).toBeNull();
  });
});

describe("previous employers from pasted LinkedIn text", () => {
  it("finds dated past roles and skips the current one", async () => {
    const { previousCompaniesFromText } = await import("@/lib/overseer");
    const text = "Experience: VP Engineering, Halden Analytics (Jan 2025–present). Head of Platform, Fernbrook Payments (2019–2024). Senior SRE, Fernbrook Payments (2016–2019).\nEngineer at Quillstone Ltd · 2012 - 2016";
    expect(previousCompaniesFromText(text, "Halden Analytics")).toEqual(["Fernbrook Payments", "Quillstone Ltd"]);
  });
});
