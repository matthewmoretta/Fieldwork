import { describe, expect, it, vi } from "vitest";
import { aiDebrief } from "@/lib/server/debrief";
import { createDeadline } from "@/lib/server/anthropic";
import { DebriefRequestSchema } from "@/lib/schema";

const cfg = { provider: "gemini" as const, apiKey: "k", model: "gemini-2.5-flash" };
const client = (text: string) => vi.fn(async () => ({ text, finish: "stop" as const }));
const req = (outcome: string) => DebriefRequestSchema.parse({ mode: "sdr", outcome, notes: "- liked it", prospect: { name: "Priya Natarajan-Hale", company: "Halden" } });

describe("AI debrief (mocked client)", () => {
  it("accepts nulls for unused fields", async () => {
    const r = await aiDebrief(cfg, createDeadline(), req("Connected – Positive"), client('{"crmNotes":"- Liked it.\\nNext step: invite.","followUpSubject":"Next steps","followUpBody":"Hi Priya, thanks.","voicemailScript":null,"reminder":null}'));
    expect(r.followUp).toEqual({ kind: "email", subject: "Next steps", body: "Hi Priya, thanks." });
    expect(r.source).toBe("ai");
  });
  it("falls back to the template for a missing piece rather than failing", async () => {
    const r = await aiDebrief(cfg, createDeadline(), req("Voicemail"), client('```json\n{"crmNotes":"- Voicemail left.","reminder":"Try Thursday morning."}\n```'));
    expect(r.followUp.kind).toBe("voicemail");
    if (r.followUp.kind === "voicemail") {
      expect(r.followUp.reminder).toBe("Try Thursday morning.");
      expect(r.followUp.script).toContain("Priya");
    }
  });
  it("flags banned phrases the model slips into an email", async () => {
    const r = await aiDebrief(cfg, createDeadline(), req("Connected – Knockback"), client('{"crmNotes":"- ok","followUpSubject":"Hi","followUpBody":"Just reaching out to circle back."}'));
    expect(r.bannedPhrases.map((b) => b.phrase).sort()).toEqual(["circle back", "reaching out"]);
  });
  it("errors cleanly when the CRM notes are missing", async () => {
    await expect(aiDebrief(cfg, createDeadline(), req("No Answer"), client('{"crmNotes":""}'))).rejects.toMatchObject({ code: "parse_failed" });
  });
});
