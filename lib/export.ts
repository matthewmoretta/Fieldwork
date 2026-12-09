import type { Dossier } from "@/lib/schema";
import type { ProspectRecord } from "@/lib/client/types";
import { toCsv } from "@/lib/csv";
import { buildWaterfall, TIER_LABEL } from "@/lib/contacts";
import { displaySourceDate, formatUkDateTime } from "@/lib/text";

/** Script text with any in-place edits applied. */
export function scriptsWithEdits(d: Dossier, edits: Record<string, string>) {
  if (d.mode === "telethon") {
    return {
      "Call opener": edits["opener"] ?? d.scripts.opener,
      "Rapport question 1": edits["rapport0"] ?? d.scripts.rapportQuestions[0] ?? "",
      "Rapport question 2": edits["rapport1"] ?? d.scripts.rapportQuestions[1] ?? "",
      "Transition to the ask": edits["transitionToAsk"] ?? d.scripts.transitionToAsk,
    };
  }
  return {
    "Email subject": edits["coldEmailSubject"] ?? d.scripts.coldEmailSubject,
    "Cold email": edits["coldEmail"] ?? d.scripts.coldEmail,
    "Cold-call opener": edits["callOpener"] ?? d.scripts.callOpener,
    "LinkedIn note": edits["linkedinNote"] ?? d.scripts.linkedinNote,
  };
}

export function recordsToCsv(records: ProspectRecord[]): string {
  const header = [
    "Name", "Mode", "Status", "Role / company", "University", "Grad year", "Phone", "Email",
    "Identity confidence", "Career stage", "Snapshot", "Hook 1", "Hook 2", "Hook 3",
    "Best phone", "Best phone confidence", "Best email", "Best email confidence",
    "Company number", "Company status",
    "Last outcome", "Last call", "Last CRM notes", "Created",
  ];
  const rows = records.map((r) => {
    const d = r.dossier;
    const last = r.calls[0];
    const contacts = buildWaterfall({ text: r.input.pastedNotes ?? "", manualPhone: r.input.phone ?? "", manualEmail: r.input.email ?? "" });
    const phone = contacts.find((c) => c.type === "phone");
    const email = contacts.find((c) => c.type === "email");
    return [
      r.input.fullName,
      r.mode === "telethon" ? "Telethon" : "SDR",
      r.status,
      r.input.roleCompany,
      r.input.university ?? "",
      r.input.gradYear ?? "",
      r.input.phone ?? "",
      r.input.email ?? "",
      d?.identityConfidence ?? "",
      d?.careerStage ?? "",
      d?.snapshot ?? "",
      ...[0, 1, 2].map((i) => (d?.hooks[i] ? `${d.hooks[i]!.headline}: ${d.hooks[i]!.detail}` : "")),
      phone ? `${phone.display}${phone.ext ? ` ext ${phone.ext}` : ""}` : "",
      phone ? TIER_LABEL[phone.tier] : "",
      email?.display ?? "",
      email ? TIER_LABEL[email.tier] : "",
      d?.corporate?.company?.number ?? "",
      d?.corporate?.company?.status ?? "",
      last?.outcome ?? "",
      last ? formatUkDateTime(last.at) : "",
      last?.crmNotes ?? "",
      formatUkDateTime(r.createdAt),
    ];
  });
  return toCsv(header, rows);
}

export function recordToMarkdown(r: ProspectRecord): string {
  const d = r.dossier;
  const out: string[] = [];
  out.push(`## ${r.input.fullName}`);
  const ranked = buildWaterfall({ text: r.input.pastedNotes ?? "", manualPhone: r.input.phone ?? "", manualEmail: r.input.email ?? "" });
  out.push(
    [
      `**Mode:** ${r.mode === "telethon" ? "Uni Telethon" : "B2B SDR"}`,
      `**Status:** ${r.status}`,
      r.input.roleCompany && `**Role / company:** ${r.input.roleCompany}`,
      ...ranked.slice(0, 4).map((c, i) => `**Contact ${i + 1}:** ${c.display}${c.ext ? ` ext ${c.ext}` : ""} (${TIER_LABEL[c.tier]}; ${c.sources.join(", ")})`),
    ]
      .filter(Boolean)
      .join("  \n"),
  );
  if (d) {
    out.push(`**Identity confidence:** ${d.identityConfidence}: ${d.identityReason}  \n**Career stage:** ${d.careerStage}`);
    out.push(`### 15-second snapshot\n${d.snapshot}`);
    out.push(
      `### Conversation hooks\n${d.hooks
        .map((h) => `${h.rank}. **${h.headline}** (${h.type})${h.stale ? " ⚠ possibly stale" : ""}  \n   ${h.detail}${h.sourceUrl ? `  \n   Source: ${h.sourceUrl}${h.sourceDate ? ` (${displaySourceDate(h.sourceDate)})` : ""}` : ""}`)
        .join("\n")}`,
    );
    if (d.verifiedFacts.length) out.push(`### Verified facts\n${d.verifiedFacts.map((f) => `- ${f.fact} (${f.sourceUrl === "pasted-notes" ? "your pasted notes" : f.sourceUrl})`).join("\n")}`);
    if (d.inferences.length) out.push(`### Educated inferences\n${d.inferences.map((f) => `- *Inference:* ${f.inference} (${f.basis})`).join("\n")}`);
    out.push(
      `### What not to say\n${d.landmines.sensitivities.map((s) => `- ${s}`).join("\n")}\n\n**Tone:** ${d.landmines.toneAdvice}  \n**Ask:** ${d.landmines.askSuggestion}`,
    );
    const scripts = scriptsWithEdits(d, r.edits);
    out.push(`### Scripts\n${Object.entries(scripts).map(([k, v]) => `**${k}**\n\n${v}`).join("\n\n")}`);
    out.push(`### Objections\n${d.objections.map((o) => `- **${o.label}:** ${o.pivot}`).join("\n")}`);
    const c = d.corporate;
    if (c?.company) {
      out.push(
        `### Companies House\n**${c.company.name}** (${c.company.number ?? "no number"}): ${c.company.status ?? "status unknown"}${c.company.incorporatedOn ? `, incorporated ${displaySourceDate(c.company.incorporatedOn)}` : ""}${c.company.city ? `, ${c.company.city}` : ""}${c.officer ? `  \n${c.officer.role}${c.officer.appointedOn ? ` since ${displaySourceDate(c.officer.appointedOn)}` : ""}` : ""}${c.signals.length ? `\n\n${c.signals.map((s) => `- ${s.label}${s.date ? ` (${displaySourceDate(s.date)})` : ""}: ${s.detail}`).join("\n")}` : ""}`,
      );
    }
    if (d.footprint?.length) out.push(`### Public footprint\n${d.footprint.map((f) => `- *${f.category}:* ${f.title}: ${f.sourceUrl}`).join("\n")}`);
  } else if (r.error) {
    out.push(`_Research failed: ${r.error.message}_`);
  }
  if (r.calls.length) {
    out.push(`### Call log\n${r.calls.map((c) => `**${formatUkDateTime(c.at)}: ${c.outcome}**\n\n${c.crmNotes}`).join("\n\n")}`);
  }
  return out.join("\n\n");
}

export function recordsToMarkdown(records: ProspectRecord[]): string {
  return `# Fieldwork export\n\nExported ${formatUkDateTime(new Date())}. ${records.length} prospect${records.length === 1 ? "" : "s"}.\n\n${records.map(recordToMarkdown).join("\n\n---\n\n")}\n`;
}
