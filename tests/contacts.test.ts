import { describe, expect, it } from "vitest";
import { buildWaterfall, normaliseEmail, normalisePhone, redactContacts, suggestDomain, summariseWaterfall, TIER_LABEL } from "@/lib/contacts";

describe("phone normaliser", () => {
  it("treats +44 7…, 07… and 0044 as the same UK mobile", () => {
    const forms = ["07700 900461", "+44 7700 900461", "+447700900461", "0044 7700 900461", "+44 (0)7700 900461", "07700-900-461", "(07700) 900461", "7700900461"];
    for (const f of forms) expect(normalisePhone(f)?.e164, f).toBe("+447700900461");
    expect(normalisePhone("07700 900461")).toMatchObject({ kind: "mobile", display: "07700 900461" });
  });
  it("classifies and formats UK landlines and non-geographic numbers", () => {
    expect(normalisePhone("020 7946 0321")).toMatchObject({ e164: "+442079460321", kind: "landline", display: "020 7946 0321" });
    expect(normalisePhone("+44 (0)161 496 0000")).toMatchObject({ kind: "landline", display: "0161 496 0000" });
    expect(normalisePhone("01632 960718")).toMatchObject({ kind: "landline", display: "01632 960718" });
    expect(normalisePhone("0300 123 4567")).toMatchObject({ kind: "non-geographic" });
    expect(normalisePhone("0800 123 4567")).toMatchObject({ kind: "freephone" });
  });
  it("keeps extensions and international numbers", () => {
    expect(normalisePhone("020 7946 0321 ext. 204")).toMatchObject({ e164: "+442079460321", ext: "204" });
    expect(normalisePhone("+44 20 7946 0321 x12")?.ext).toBe("12");
    expect(normalisePhone("+1 (415) 555-0101")).toMatchObject({ e164: "+14155550101", kind: "international" });
    expect(normalisePhone("+353 1 555 0199")?.e164).toBe("+35315550199");
  });
  it("rejects things that aren't phone numbers", () => {
    for (const bad of ["2023", "12/03/2026", "0161 496", "+44 20 7946", "£28,000,000", "ID 10023", "0123456789012345"]) expect(normalisePhone(bad), bad).toBeNull();
  });
});

describe("email normaliser", () => {
  it("lower-cases and classifies work, personal and generic", () => {
    expect(normaliseEmail("Priya@Halden-Analytics.example")).toEqual({ email: "priya@halden-analytics.example", kind: "work" });
    expect(normaliseEmail("someone@gmail.com")?.kind).toBe("personal");
    expect(normaliseEmail("info@halden.example")?.kind).toBe("generic");
    expect(normaliseEmail("sales@halden.example")?.kind).toBe("generic");
    expect(normaliseEmail("logo@2x.png")).toBeNull();
  });
  it("suggests fixes for obvious domain typos", () => {
    expect(suggestDomain("gmial.com")).toBe("gmail.com");
    expect(suggestDomain("hotmial.co.uk")).toBe("hotmail.co.uk");
    expect(suggestDomain("halden.con")).toBe("halden.com");
    expect(suggestDomain("acme.couk")).toBe("acme.co.uk");
    expect(suggestDomain("gmail.com")).toBeNull();
    expect(suggestDomain("halden-analytics.example")).toBeNull();
  });
});

const MULTI = `Apollo
Priya Natarajan-Hale · VP Engineering · Halden Analytics
Email: priya@halden-analytics.example
Mobile: +44 7700 900123
Company phone: +44 161 496 0000

--- Lusha ---
priya@halden-analytics.example
Direct: 07700 900123
p.natarajan@gmail.com

Kaspr
Phone: 07700 900987
Email: PRIYA@HALDEN-ANALYTICS.EXAMPLE
info@halden-analytics.example
Profile: https://www.linkedin.example/in/priya-natarajan-hale-1234567890`;

describe("multi-source waterfall", () => {
  const w = buildWaterfall({ text: MULTI });

  it("deduplicates across sources and formats", () => {
    expect(w.filter((c) => c.value === "+447700900123")).toHaveLength(1);
    expect(w.filter((c) => c.value === "priya@halden-analytics.example")).toHaveLength(1);
    expect(w.find((c) => c.value === "priya@halden-analytics.example")!.occurrences).toBe(3);
  });

  it("attributes each contact to the nearest source label", () => {
    expect(w.find((c) => c.value === "+447700900123")!.sources).toEqual(["Apollo", "Lusha"]);
    expect(w.find((c) => c.value === "priya@halden-analytics.example")!.sources).toEqual(["Apollo", "Lusha", "Kaspr"]);
    expect(w.find((c) => c.value === "+447700900987")!.sources).toEqual(["Kaspr"]);
  });

  it("ignores digits inside URLs", () => {
    expect(w.some((c) => c.value.includes("1234567890"))).toBe(false);
  });

  it("ranks consensus first, then direct mobile, work email, personal email, then switchboard/generic", () => {
    expect(w.map((c) => [c.display, c.tier])).toEqual([
      ["07700 900123", "consensus"],
      ["priya@halden-analytics.example", "consensus"],
      ["07700 900987", "direct-mobile"],
      ["p.natarajan@gmail.com", "personal-email"],
      ["0161 496 0000", "switchboard"],
      ["info@halden-analytics.example", "switchboard"],
    ]);
    expect(TIER_LABEL[w[0]!.tier]).toBe("Consensus (2+ sources)");
  });

  it("builds dialable tel: and mailto: links, with extensions", () => {
    expect(w[0]!.href).toBe("tel:+447700900123");
    expect(buildWaterfall({ text: "Lusha\nDirect: 020 7946 0321 ext 204" })[0]).toMatchObject({ href: "tel:+442079460321,204", tier: "direct-line" });
  });

  it("counts separate unlabelled pasted blocks as separate sources", () => {
    const x = buildWaterfall({ text: "07700 900461\njo@acme.example\n\n\n+44 7700 900461\n\n---\n07700900461" });
    expect(x[0]).toMatchObject({ value: "+447700900461", tier: "consensus", sources: ["Paste block 1", "Paste block 2", "Paste block 3"] });
    expect(x.find((c) => c.type === "email")!.tier).toBe("work-email");
  });

  it("calls a single unlabelled paste 'Your paste', not 'Paste block 1'", () => {
    expect(buildWaterfall({ text: "Mobile: 07700 900461", manualPhone: "07700 900461" })[0]!.sources).toEqual(["Your paste", "Entered by you"]);
  });

  it("merges the manual phone and email fields as a source", () => {
    const x = buildWaterfall({ text: "Apollo\nMobile: 07700 900461", manualPhone: "+44 7700 900461", manualEmail: "Jo@Acme.example" });
    expect(x[0]).toMatchObject({ tier: "consensus", sources: ["Apollo", "Entered by you"] });
    expect(x[1]).toMatchObject({ value: "jo@acme.example", tier: "work-email" });
  });

  it("treats a main-line landline as switchboard even if two tools return it", () => {
    const x = buildWaterfall({ text: "Apollo\nCompany phone: 020 7946 0000\nLusha\nMain line: 020 7946 0000" });
    expect(x[0]!.tier).toBe("switchboard");
  });

  it("doesn't mistake dates, year ranges or salaries for phones", () => {
    expect(buildWaterfall({ text: "VP Engineering (Jan 2025 – present)\nJoined 01/02/2025\nRaised £28,000,000\n2016-2019 Senior SRE" })).toEqual([]);
  });

  it("summarises what it found", () => {
    expect(summariseWaterfall(w)).toBe("Found 3 phones, 3 emails from Apollo, Lusha, Kaspr · 2 confirmed by 2+ sources.");
  });
});

describe("redaction before the model", () => {
  it("strips phones and emails but keeps URLs", () => {
    const r = redactContacts("Mobile: 07700 900123\npriya@halden.example\nhttps://linkedin.example/in/priya-1234567890\nVP since 2025");
    expect(r).toBe("Mobile: [phone]\n[email]\nhttps://linkedin.example/in/priya-1234567890\nVP since 2025");
  });
});
