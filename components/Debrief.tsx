"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { OUTCOMES, type DebriefResult, type Outcome } from "@/lib/schema";
import type { ProspectRecord } from "@/lib/client/types";
import { addCallLog, getState, isDemo, newId, nextProspectId, setActive, useStore } from "@/lib/client/store";
import { debrief } from "@/lib/client/api";
import { statusForOutcome } from "@/lib/debrief/templates";
import { formatUkDateTime } from "@/lib/text";
import { Badge, Button, CopyButton, Kbd, ModKey, cx, inputClass, textareaClass } from "./ui";

export function Debrief({ rec }: { rec: ProspectRecord }) {
  const demo = useStore((s) => isDemo(s));
  const [outcome, setOutcome] = useState<Outcome>("Connected – Positive");
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<DebriefResult | null>(null);
  const [crm, setCrm] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const uid = useId();

  const [lastId, setLastId] = useState(rec.id);
  if (rec.id !== lastId) {
    setLastId(rec.id);
    setNotes("");
    setResult(null);
    setWarning(null);
    setSaved(null);
  }

  async function format() {
    setBusy(true);
    setSaved(null);
    const d = rec.dossier;
    let out: Awaited<ReturnType<typeof debrief>>;
    try {
      out = await debrief({
      mode: rec.mode,
      outcome,
      notes,
      prospect: {
        name: d?.name ?? rec.input.fullName,
        role: d?.currentRole ?? "",
        company: d?.company ?? "",
        university: rec.input.university ?? "",
        gradYear: rec.input.gradYear ?? "",
      },
      callerName: getState().settings.callerName,
    });
    } finally {
      setBusy(false);
    }
    const { result: r, warning: w } = out;
    setResult(r);
    setWarning(w ?? null);
    setCrm(r.crmNotes);
    if (r.followUp.kind === "email") {
      setSubject(r.followUp.subject);
      setBody(r.followUp.body);
    } else if (r.followUp.kind === "voicemail") {
      setSubject("");
      setBody(r.followUp.script);
    } else {
      setSubject("");
      setBody(r.followUp.text);
    }
  }

  function save(andNext = false) {
    if (!result) return;
    const status = statusForOutcome(outcome);
    const followUp =
      result.followUp.kind === "email"
        ? { kind: "email" as const, subject, body }
        : result.followUp.kind === "voicemail"
          ? { ...result.followUp, script: body }
          : { kind: "reminder" as const, text: body };
    addCallLog(rec.id, { id: newId(), at: new Date().toISOString(), outcome, notes, crmNotes: crm, followUp, debriefSource: result.source }, status);
    setSaved(`Saved. Status set to ${status}.`);
    if (andNext) {
      const id = nextProspectId();
      if (id && id !== rec.id) {
        setActive(id);
        window.scrollTo({ top: 0 });
      }
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (!busy) void format();
    }
  }

  const followKind = result?.followUp.kind;

  return (
    <div className="rounded-md border border-hairline bg-sheet">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline px-6 py-3">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[11px] text-slate">C</span>
          <h2 className="font-serif text-[24px] italic leading-none text-ink">After the call</h2>
          <span className="font-mono text-[11px] text-slate">10-second debrief</span>
        </div>
        <Badge tone={demo ? "warn" : "accent"}>{demo ? "Offline templates" : "AI polish"}</Badge>
      </div>

      <div className="grid gap-6 px-6 py-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]" onKeyDown={onKeyDown}>
        <div className="flex flex-col gap-3">
          <fieldset>
            <legend className="mb-1.5 text-[12px] font-medium text-ink">Outcome</legend>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2" role="radiogroup">
              {OUTCOMES.map((o) => (
                <label
                  key={o}
                  className={cx(
                    "flex min-h-9 cursor-pointer items-center gap-2 rounded-sm border px-2.5 py-1.5 text-[12px] leading-tight transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
                    outcome === o ? "border-accent bg-accent-soft font-medium text-ink" : "border-hairline-strong text-slate hover:text-ink",
                  )}
                >
                  <input type="radio" name={`${uid}-outcome`} value={o} checked={outcome === o} onChange={() => setOutcome(o)} className="sr-only" />
                  <span className={cx("h-2 w-2 rounded-full border", outcome === o ? "border-accent bg-accent" : "border-hairline-strong")} aria-hidden />
                  {o}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${uid}-notes`} className="text-[12px] font-medium text-ink">
              Rough notes
            </label>
            <textarea
              id={`${uid}-notes`}
              rows={5}
              className={cx(textareaClass, "font-mono text-[12.5px]")}
              placeholder={"- loved the orchestra, played cello 01–04\n- happy to give £20/month\n- prefers email"}
              value={notes}
              maxLength={6000}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="primary" onClick={() => void format()} disabled={busy} aria-keyshortcuts="Control+Enter Meta+Enter">
              {busy ? "Formatting…" : "Format Notes"}
              <span aria-hidden className="ml-1 flex items-center gap-0.5 opacity-80">
                <Kbd className="!border-accent-ink/30 !text-accent-ink">
                  <ModKey />
                </Kbd>
                <Kbd className="!border-accent-ink/30 !text-accent-ink">↵</Kbd>
              </span>
            </Button>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {!result ? (
            <div className="flex h-full min-h-[160px] items-center justify-center rounded-sm border border-dashed border-hairline-strong p-6 text-center text-[12.5px] text-slate">
              Pick the outcome, jot a few bullets, then Format Notes. You&apos;ll get clean {rec.mode === "telethon" ? "donor database" : "CRM"} notes and{" "}
              {outcome === "Voicemail" ? "a voicemail script" : outcome === "No Answer" ? "a next-attempt reminder" : "a follow-up email"}.
            </div>
          ) : (
            <>
              {warning && <p className="rounded-sm border border-warn-line bg-warn-soft px-3 py-2 text-[12px] text-warn">{warning}</p>}
              {result.bannedPhrases.length > 0 && (
                <p className="rounded-sm border border-danger-line bg-danger-soft px-3 py-2 text-[12px] text-danger">
                  Banned phrase{result.bannedPhrases.length > 1 ? "s" : ""}: {result.bannedPhrases.map((b) => `“${b.phrase}” (${b.field})`).join(", ")}. Edit before sending.
                </p>
              )}
              <OutputBlock id={`${uid}-crm`} label={rec.mode === "telethon" ? "Donor database notes" : "CRM notes"} value={crm} onChange={setCrm} mono />
              {followKind === "email" && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor={`${uid}-subj`} className="text-[12.5px] font-semibold text-ink">
                      Follow-up email
                    </label>
                    <CopyButton text={`${subject}\n\n${body}`} label="Copy all" what="of the email" />
                  </div>
                  <div className="flex gap-1.5">
                    <input id={`${uid}-subj`} className={cx(inputClass, "font-medium")} value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Email subject" />
                    <CopyButton text={subject} label="Copy" what="subject" />
                  </div>
                  <textarea aria-label="Email body" rows={7} className={cx(textareaClass, "autogrow text-[13.5px] leading-[1.6]")} value={body} onChange={(e) => setBody(e.target.value)} />
                </div>
              )}
              {followKind === "voicemail" && (
                <>
                  <OutputBlock id={`${uid}-vm`} label="Voicemail script" value={body} onChange={setBody} />
                  {result.followUp.kind === "voicemail" && <p className="font-mono text-[11.5px] text-slate">↻ {result.followUp.reminder}</p>}
                </>
              )}
              {followKind === "reminder" && <OutputBlock id={`${uid}-rem`} label="Next-attempt reminder" value={body} onChange={setBody} />}
              <div className="flex items-center gap-3">
                <Button variant="primary" onClick={() => save(true)}>
                  Save &amp; next prospect →
                </Button>
                <Button variant="ghost" size="sm" onClick={() => save(false)}>
                  Save only
                </Button>
                <span role="status" className="text-[12px] text-accent-text">
                  {saved}
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {rec.calls.length > 0 && (
        <div className="border-t border-hairline px-6 py-4">
          <div className="label-caps mb-2">Call log</div>
          <ol className="flex flex-col gap-2">
            {rec.calls.map((c) => (
              <li key={c.id} className="text-[12.5px]">
                <details>
                  <summary className="cursor-pointer select-none">
                    <span className="font-mono text-[11px] text-slate">{formatUkDateTime(c.at)}</span> <span className="ml-1 font-medium text-ink">{c.outcome}</span>
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap rounded-sm bg-sunk p-3 font-mono text-[11.5px] leading-relaxed text-ink">{c.crmNotes}</pre>
                </details>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function OutputBlock({ id, label, value, onChange, mono }: { id: string; label: string; value: string; onChange: (v: string) => void; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-[12.5px] font-semibold text-ink">
          {label}
        </label>
        <CopyButton text={value} what={label.toLowerCase()} />
      </div>
      <textarea id={id} rows={6} className={cx(textareaClass, "autogrow leading-[1.6]", mono ? "font-mono text-[12px]" : "text-[13.5px]")} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
