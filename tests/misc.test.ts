import { describe, expect, it } from "vitest";
import { DEMO_FIXTURES } from "@/lib/fixtures/demo";
import { DossierSchema, COLD_EMAIL_WORD_LIMIT, LINKEDIN_NOTE_CHAR_LIMIT } from "@/lib/schema";
import { countChars, countWords } from "@/lib/text";
import { templateDebrief, statusForOutcome } from "@/lib/debrief/templates";
import { migrateRecords } from "@/lib/client/persist";
import { rateLimit, resetRateLimits, safeEqual } from "@/lib/server/guard";
import { recordsToCsv, recordsToMarkdown } from "@/lib/export";
import type { ProspectRecord } from "@/lib/client/types";

describe("demo fixtures", () => {
  it("has the three required dossiers, all schema-valid and clean", () => {
    expect(DEMO_FIXTURES).toHaveLength(3);
    for (const f of DEMO_FIXTURES) {
      expect(DossierSchema.safeParse(f.dossier).success).toBe(true);
      expect(f.dossier.meta.bannedPhrases).toEqual([]);
      expect(f.dossier.objections).toHaveLength(4);
    }
    expect(DEMO_FIXTURES.map((f) => f.input.gradYear || f.input.roleCompany)).toEqual(["2023", "2004", "VP Engineering, Halden Analytics"]);
  });
  it("keeps the SDR email and LinkedIn note inside the limits", () => {
    const sdr = DEMO_FIXTURES.find((f) => f.dossier.mode === "sdr")!.dossier;
    if (sdr.mode !== "sdr") throw new Error();
    expect(countWords(sdr.scripts.coldEmail)).toBeLessThanOrEqual(COLD_EMAIL_WORD_LIMIT);
    expect(countChars(sdr.scripts.linkedinNote)).toBeLessThanOrEqual(LINKEDIN_NOTE_CHAR_LIMIT);
  });
});

describe("debrief templates", () => {
  const base = { mode: "telethon" as const, notes: "- loved the orchestra\n- happy to give £20/month", prospect: { name: "Marcus Penhallow", role: "Finance Director", company: "Corve", university: "University of Ashworth", gradYear: "2004" } };
  it("produces CRM notes and a follow-up email for a connected call", () => {
    const r = templateDebrief({ ...base, outcome: "Connected – Positive" }, new Date(2026, 11, 8, 19));
    expect(r.crmNotes).toContain("Date: 08/12/2026");
    expect(r.crmNotes).toContain("- Loved the orchestra.");
    expect(r.followUp.kind).toBe("email");
    expect(r.bannedPhrases).toEqual([]);
  });
  it("produces a voicemail script or reminder instead of an email", () => {
    expect(templateDebrief({ ...base, outcome: "Voicemail" }).followUp.kind).toBe("voicemail");
    const na = templateDebrief({ ...base, outcome: "No Answer" }, new Date(2026, 11, 11, 19)); // Friday
    expect(na.followUp.kind).toBe("reminder");
    if (na.followUp.kind === "reminder") expect(na.followUp.text).toContain("15/12/2026"); // skips the weekend
  });
  it("knockback emails make no further ask", () => {
    const r = templateDebrief({ ...base, outcome: "Connected – Knockback" });
    if (r.followUp.kind !== "email") throw new Error();
    expect(r.followUp.body).toMatch(/no expectation/);
  });
  it("maps outcomes to queue statuses", () => {
    expect(statusForOutcome("Connected – Positive")).toBe("Booked");
    expect(statusForOutcome("No Answer")).toBe("Called");
  });
});

describe("storage migrations", () => {
  it("upgrades an unversioned v0 array and fixes bad statuses", () => {
    const out = migrateRecords([{ id: "a", input: { fullName: "X" }, status: "Weird" }]);
    expect(out[0]).toMatchObject({ id: "a", status: "Queued", attempts: 0, edits: {}, calls: [] });
  });
  it("reads v2 envelopes and drops junk", () => {
    expect(migrateRecords({ version: 2, data: [{ id: "b", input: {}, status: "Ready", calls: [], edits: {} }, null, 5] })).toHaveLength(1);
    expect(migrateRecords("garbage")).toEqual([]);
  });
});

describe("server guard", () => {
  it("compares passcodes in constant time", () => {
    expect(safeEqual("s3cret-sample", "s3cret-sample")).toBe(true);
    expect(safeEqual("s3cret-sample", "s3cret-sample5")).toBe(false);
    expect(safeEqual("", "s3cret-sample")).toBe(false);
  });
  it("rate-limits per key in a sliding window", () => {
    resetRateLimits();
    for (let i = 0; i < 3; i++) expect(rateLimit("t", 3, 1000, 100 + i).allowed).toBe(true);
    expect(rateLimit("t", 3, 1000, 200).allowed).toBe(false);
    expect(rateLimit("t", 3, 1000, 1200).allowed).toBe(true);
  });
});

describe("exports", () => {
  const f = DEMO_FIXTURES[2]!;
  const rec: ProspectRecord = { id: "r", mode: "sdr", input: f.input, context: f.context, status: "Ready", dossier: f.dossier, error: null, createdAt: "2026-12-08T10:00:00Z", updatedAt: "2026-12-08T10:00:00Z", source: "single", attempts: 1, calls: [], edits: { linkedinNote: "Edited note" } };
  it("exports Markdown with edits applied", () => {
    const md = recordsToMarkdown([rec]);
    expect(md).toContain("## Priya Natarajan-Hale");
    expect(md).toContain("Edited note");
  });
  it("exports CSV rows", () => {
    expect(recordsToCsv([rec]).split("\r\n")[1]).toContain('"Priya Natarajan-Hale","SDR","Ready"');
  });
});
