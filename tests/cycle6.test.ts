import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { aiDebrief } from "@/lib/server/debrief";
import { createDeadline } from "@/lib/server/anthropic";
import { DebriefRequestSchema } from "@/lib/schema";

const client = (text: string) => ({ messages: { create: vi.fn(async () => ({ content: [{ type: "text", text }], stop_reason: "end_turn" })) } }) as unknown as Anthropic;
const req = (outcome: string) => DebriefRequestSchema.parse({ mode: "sdr", outcome, notes: "- liked it", prospect: { name: "Priya Natarajan-Hale", company: "Halden" } });

describe("AI debrief (mocked client)", () => {
  it("accepts nulls for unused fields", async () => {
    const r = await aiDebrief(client('{"crmNotes":"- Liked it.\\nNext step: invite.","followUpSubject":"Next steps","followUpBody":"Hi Priya, thanks.","voicemailScript":null,"reminder":null}'), "m", createDeadline(), req("Connected – Positive"));
    expect(r.followUp).toEqual({ kind: "email", subject: "Next steps", body: "Hi Priya, thanks." });
    expect(r.source).toBe("ai");
  });
  it("falls back to the template for a missing piece rather than failing", async () => {
    const r = await aiDebrief(client('```json\n{"crmNotes":"- Voicemail left.","reminder":"Try Thursday morning."}\n```'), "m", createDeadline(), req("Voicemail"));
    expect(r.followUp.kind).toBe("voicemail");
    if (r.followUp.kind === "voicemail") {
      expect(r.followUp.reminder).toBe("Try Thursday morning.");
      expect(r.followUp.script).toContain("Priya");
    }
  });
  it("flags banned phrases the model slips into an email", async () => {
    const r = await aiDebrief(client('{"crmNotes":"- ok","followUpSubject":"Hi","followUpBody":"Just reaching out to circle back."}'), "m", createDeadline(), req("Connected – Knockback"));
    expect(r.bannedPhrases.map((b) => b.phrase).sort()).toEqual(["circle back", "reaching out"]);
  });
  it("errors cleanly when the CRM notes are missing", async () => {
    await expect(aiDebrief(client('{"crmNotes":""}'), "m", createDeadline(), req("No Answer"))).rejects.toMatchObject({ code: "parse_failed" });
  });
});
