import { describe, expect, it } from "vitest";
import { csvCell, parseBatch, parseDelimited, toCsv } from "@/lib/csv";

describe("Power Hour parsing", () => {
  it("handles a header row with quoted fields containing commas", () => {
    const r = parseBatch(`Name, Grad Year, Role, Phone, Email\nIsla Brennan, 2023, Analyst, 07700 900461, isla@mail.example\nMarcus Penhallow, 2004, "Finance Director, Corve & Tamar", 01632 960718, m@mail.example`);
    expect(r.hadHeader).toBe(true);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[1]).toMatchObject({ fullName: "Marcus Penhallow", gradYear: "2004", role: "Finance Director, Corve & Tamar", email: "m@mail.example" });
  });
  it("handles tab-separated rows with no header", () => {
    const r = parseBatch("Priya Natarajan-Hale\tHalden Analytics\tVP Engineering\t020 7946 0321\tpriya@halden.example");
    expect(r.hadHeader).toBe(false);
    expect(r.rows[0]).toMatchObject({ fullName: "Priya Natarajan-Hale", company: "Halden Analytics", role: "VP Engineering", phone: "020 7946 0321", email: "priya@halden.example" });
  });
  it("recognises fields out of order and doesn't mistake data for a header", () => {
    const r = parseBatch("Jo Smith, jo@x.example, University of Ashworth, Head of Accounts");
    expect(r.hadHeader).toBe(false);
    expect(r.rows[0]).toMatchObject({ fullName: "Jo Smith", email: "jo@x.example", company: "University of Ashworth", role: "Head of Accounts" });
  });
  it("accepts names on their own, skips blank lines and caps at 15", () => {
    const lines = Array.from({ length: 18 }, (_, i) => `Person ${i + 1}`).join("\n\n");
    const r = parseBatch(lines);
    expect(r.rows).toHaveLength(15);
    expect(r.truncated).toBe(3);
  });
  it("supports escaped quotes and line breaks inside quotes", () => {
    expect(parseDelimited('"A ""quoted"" name","line\nbreak"', ",")).toEqual([['A "quoted" name', "line\nbreak"]]);
  });
});

describe("CSV export", () => {
  it("quotes, escapes and guards against formula injection", () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell(null)).toBe('""');
  });
  it("adds a BOM and CRLF for Excel", () => {
    const csv = toCsv(["Name", "Ask"], [["Isla", "£5"]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toBe('﻿"Name","Ask"\r\n"Isla","£5"\r\n');
  });
});

describe("real CRM exports (cycle 4)", () => {
  it("joins Salesforce First Name / Last Name and maps Account Name and Title", () => {
    const r = parseBatch("First Name,Last Name,Title,Account Name,Phone,Email\nPriya,Natarajan-Hale,VP Engineering,Halden Analytics,020 7946 0321,priya@h.example");
    expect(r.rows[0]).toMatchObject({ fullName: "Priya Natarajan-Hale", role: "VP Engineering", company: "Halden Analytics", phone: "020 7946 0321" });
  });
  it("reads a HubSpot tab export", () => {
    const r = parseBatch("First Name\tLast Name\tJob Title\tCompany Name\tMobile Phone Number\tEmail\nTom\tAchterberg\tHead of Platform\tQuillstone\t020 7946 0988\ttom@q.example");
    expect(r.rows[0]).toMatchObject({ fullName: "Tom Achterberg", role: "Head of Platform", company: "Quillstone", phone: "020 7946 0988" });
  });
  it("reads a Raiser's Edge alumni export and ignores the ID column", () => {
    const r = parseBatch("Constituent ID,Preferred Name,Surname,Class Year,Primary Business Name,Home Phone,Email Address\n10023,Isla,Brennan,2023,Larchmere Consulting,07700 900461,isla@m.example");
    expect(r.hadHeader).toBe(true);
    expect(r.rows[0]).toMatchObject({ fullName: "Isla Brennan", gradYear: "2023", company: "Larchmere Consulting", email: "isla@m.example" });
  });
  it("puts the role in the right place for header-less telethon rows (Name, Grad Year, Role)", () => {
    const r = parseBatch("Marcus Penhallow\t2004\tFinance Director\t01632 960718\tm@m.example");
    expect(r.rows[0]).toMatchObject({ fullName: "Marcus Penhallow", gradYear: "2004", role: "Finance Director", company: "" });
  });
});
