import type { DebriefRequestDraft, DebriefResult, FollowUp, Outcome } from "@/lib/schema";
import { formatUkDate, scanFields } from "@/lib/text";

/**
 * Offline "smart templates" for the debrief. Used in Demo Mode, and as a
 * fallback if the AI call fails, so the caller always gets usable notes.
 */

function cleanBullets(notes: string): string[] {
  return notes
    .split(/\r?\n|;\s+|•/)
    .map((l) => l.replace(/^\s*[-*•–]\s*/, "").trim())
    .filter(Boolean)
    .map((l) => l.charAt(0).toUpperCase() + l.slice(1))
    .map((l) => (/[.!?]$/.test(l) ? l : `${l}.`));
}

function firstName(full: string) {
  return full.trim().split(/\s+/)[0] ?? full;
}

function addWorkingDays(from: Date, days: number) {
  const d = new Date(from);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) added++;
  }
  return d;
}

export function templateDebrief(input: DebriefRequestDraft, now: Date = new Date()): DebriefResult {
  const mode = input.mode;
  const outcome: Outcome = input.outcome;
  const p = input.prospect;
  const name = p.name || "the prospect";
  const first = firstName(name);
  const bullets = cleanBullets(input.notes ?? "");
  const caller = input.callerName?.trim() || (mode === "telethon" ? "[Caller name]" : "[Your name]");
  const today = formatUkDate(now);
  const nextAttempt = formatUkDate(addWorkingDays(now, outcome === "No Answer" ? 2 : 3));
  const org = mode === "telethon" ? p.university || "the university" : p.company || "their company";

  const header = [
    `Date: ${today}`,
    `Contact: ${name}${p.role ? `, ${p.role}` : ""}${mode === "sdr" && p.company ? ` at ${p.company}` : ""}`,
    mode === "telethon" && (p.university || p.gradYear)
      ? `Alumni record: ${[p.university, p.gradYear ? `class of ${p.gradYear}` : ""].filter(Boolean).join(", ")}`
      : null,
    `Outcome: ${outcome}`,
  ].filter(Boolean);

  const body = bullets.length ? bullets.map((b) => `- ${b}`).join("\n") : "- No notes recorded.";

  const nextStep: Record<Outcome, string> = {
    "Connected – Positive":
      mode === "telethon"
        ? "Next step: send thank-you (and gift confirmation, if a gift was made) within 24 hours."
        : "Next step: send calendar invite and follow-up email today.",
    "Connected – Knockback":
      mode === "telethon"
        ? "Next step: respect their decision. Mark as no ask this campaign; keep on general alumni mailings only if they're happy to."
        : "Next step: log objection; nurture sequence, revisit in 90 days if a new signal appears.",
    Voicemail: `Next step: left voicemail. Try again on ${nextAttempt}, different time of day.`,
    "No Answer": `Next step: no answer. Try again on ${nextAttempt}, different time of day. Max 3 attempts.`,
  };

  const crmNotes = [...header, "", "Notes:", body, "", nextStep[outcome]].join("\n");

  let followUp: FollowUp;
  if (outcome === "Voicemail") {
    followUp = {
      kind: "voicemail",
      script:
        mode === "telethon"
          ? `Hi ${first}, it's ${caller}, a current student calling from ${org}. Nothing urgent: I was hoping to hear a bit about your time here and share what's happening on campus. I'll try you again another day. Thanks, and have a good evening.`
          : `Hi ${first}, it's ${caller}. I'm calling about something specific to ${org}; I'll drop you a short email so you can decide if it's worth ten minutes. If easier, call me back on [your number]. Thanks.`,
      reminder: `Try again on ${nextAttempt}, at a different time of day.`,
    };
  } else if (outcome === "No Answer") {
    followUp = {
      kind: "reminder",
      text: `No answer on ${today}. Next attempt: ${nextAttempt}, ideally ${now.getHours() < 13 ? "late afternoon" : "late morning"}. Don't leave more than one voicemail a week.`,
    };
  } else if (outcome === "Connected – Positive") {
    followUp =
      mode === "telethon"
        ? {
            kind: "email",
            subject: `Thank you from ${org}`,
            body: `Dear ${first},\n\nThank you for taking the time to talk with me this evening. It was lovely to hear about your time at ${org}${bullets[0] ? `, especially ${lowerFirst(stripStop(bullets[0]))}` : ""}.\n\nYour support makes a real difference to current students. If you chose to make a gift, you'll receive a separate confirmation, and you can change or cancel it at any time by replying to this email.\n\nWith thanks,\n${caller}\nStudent caller, ${org}`,
          }
        : {
            kind: "email",
            subject: `Our call: next steps`,
            body: `Hi ${first},\n\nThanks for the time today.${bullets[0] ? ` You mentioned ${lowerFirst(stripStop(bullets[0]))}.` : ""} As agreed, I've sent a calendar invite; if the time doesn't work, reply with one that does.\n\nI'll bring a short agenda so we keep it to the point.\n\nBest,\n${caller}`,
          };
  } else {
    followUp =
      mode === "telethon"
        ? {
            kind: "email",
            subject: `Thank you for talking with me`,
            body: `Dear ${first},\n\nThank you for taking my call this evening and for being so open with me. I completely understand, and there's no expectation at all.\n\nIf you'd ever like to hear about events or ways to stay in touch with ${org}, just reply to this email.\n\nBest wishes,\n${caller}\nStudent caller, ${org}`,
          }
        : {
            kind: "email",
            subject: `Thanks for the straight answer`,
            body: `Hi ${first},\n\nThanks for being direct on the phone today. I won't fill your inbox.\n\nIf priorities change later this year, I'm happy to pick it up again; otherwise, all the best with ${org}.\n\nBest,\n${caller}`,
          };
  }

  const fields: Record<string, string> = { "CRM notes": crmNotes };
  if (followUp.kind === "email") fields["Follow-up email"] = followUp.body;
  if (followUp.kind === "voicemail") fields["Voicemail script"] = followUp.script;

  return { crmNotes, followUp, source: "template", bannedPhrases: scanFields(fields) };
}

function stripStop(s: string) {
  return s.replace(/[.!?]+$/, "");
}
function lowerFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function statusForOutcome(outcome: Outcome): "Booked" | "Called" {
  return outcome === "Connected – Positive" ? "Booked" : "Called";
}
