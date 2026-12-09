"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { buildWaterfall, summariseWaterfall } from "@/lib/contacts";
import { takeCollected } from "@/lib/collector";
import { ExtensionCollector } from "./ExtensionCollector";
import { MAX_PASTE_CHARS, ProspectInputSchema, hasAnchor, type Mode, type ProspectInputDraft } from "@/lib/schema";
import { addRecords, aiPreflight, createRecord, getState, isDemo, setActive, setMode, useStore } from "@/lib/client/store";
import { researchRecord } from "@/lib/client/runner";
import { fixturesForMode } from "@/lib/fixtures/demo";
import { Button, Field, Kbd, ModKey, cx, inputClass, textareaClass } from "./ui";

const EMPTY: Omit<ProspectInputDraft, "mode"> = {
  fullName: "",
  roleCompany: "",
  university: "",
  gradYear: "",
  subject: "",
  linkedinUrl: "",
  phone: "",
  email: "",
  clue: "",
  pastedNotes: "",
};

export function ProspectForm() {
  const mode = useStore((s) => s.mode);
  const demo = useStore((s) => isDemo(s));
  const offering = useStore((s) => s.settings.offering[s.mode]);
  const [drafts, setDrafts] = useState<Record<Mode, typeof EMPTY>>({ telethon: { ...EMPTY }, sdr: { ...EMPTY } });
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();
  const d = drafts[mode];

  // Text sent by the "Send to Fieldwork" bookmarklet.
  const [collected, setCollected] = useState<string | null>(null);
  useEffect(() => {
    const c = takeCollected();
    if (!c) return;
    // The collector is a B2B tool (LinkedIn + contact extensions), so a hand-off lands in SDR mode.
    setMode("sdr");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off hand-off from sessionStorage
    setDrafts((all) => {
      const cur = all.sdr;
      return {
        ...all,
        sdr: {
          ...cur,
          fullName: cur.fullName || c.name || "",
          linkedinUrl: cur.linkedinUrl || c.linkedinUrl || "",
          pastedNotes: [cur.pastedNotes, c.text].filter(Boolean).join("\n\n").slice(0, 60_000),
        },
      };
    });
    setExpanded(true);
    setCollected(`Collected ${c.text.length.toLocaleString("en-GB")} characters${c.source ? ` from ${c.source}` : ""}. Check it, add an anchor if needed, then build the dossier.`);
  }, []);

  useEffect(() => {
    const focus = () => setTimeout(() => nameRef.current?.focus(), 0);
    window.addEventListener("fw:focus-name", focus);
    return () => window.removeEventListener("fw:focus-name", focus);
  }, []);

  const set = (k: keyof typeof EMPTY, v: string) => setDrafts((all) => ({ ...all, [mode]: { ...all[mode], [k]: v } }));

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    const parsed = ProspectInputSchema.safeParse({ ...d, mode });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the form.");
      nameRef.current?.focus();
      return;
    }
    const p = parsed.data;
    // Pre-flight: block only when there's no key in Settings AND none on the server.
    const missingKey = aiPreflight();
    if (missingKey) {
      setError(missingKey);
      return;
    }
    if (!hasAnchor(p)) {
      setError("Add at least one anchor (role/company, university, LinkedIn or a clue) so Fieldwork never searches a bare name.");
      return;
    }
    const s = getState();
    const rec = createRecord(p, { callerName: s.settings.callerName, offering: s.settings.offering[mode] }, "single");
    addRecords([rec]);
    setActive(rec.id);
    // Ready for the next prospect straight away; this one's details live on its record.
    setDrafts((all) => ({ ...all, [mode]: { ...EMPTY } }));
    setExpanded(false);
    setBusy(true);
    try {
      await researchRecord(rec.id, { retry: false });
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void submit();
    }
  }

  // Cycles through the examples so each click shows a different one.
  const exampleIndex = useRef(0);
  function loadExample() {
    const list = fixturesForMode(mode);
    const f = list[exampleIndex.current++ % list.length]!;
    const { mode: _m, ...rest } = f.input;
    void _m;
    setDrafts((all) => ({ ...all, [mode]: { ...rest } }));
  }

  const id = (k: string) => `${uid}-${k}`;
  const waterfallSummary = useMemo(
    () => summariseWaterfall(buildWaterfall({ text: d.pastedNotes ?? "", manualPhone: d.phone ?? "", manualEmail: d.email ?? "" })),
    [d.pastedNotes, d.phone, d.email],
  );
  const pasteLen = (d.pastedNotes ?? "").length;

  return (
    <form ref={formRef} onSubmit={submit} onKeyDown={onKeyDown} className="flex flex-col gap-3.5 px-4 py-5 min-[900px]:px-5" noValidate aria-describedby={error ? id("err") : undefined}>
      <div className="flex items-baseline justify-between">
        <h2 className="font-serif text-[20px] leading-none text-ink">{mode === "telethon" ? "Who are you calling?" : "Who's the buyer?"}</h2>
        {demo && (
          <button type="button" onClick={loadExample} className="font-mono text-[11px] text-accent-text underline decoration-hairline-strong underline-offset-4 hover:decoration-current">
            Fill an example
          </button>
        )}
      </div>

      <Field label="Full name" htmlFor={id("name")} hint="required">
        <input ref={nameRef} id={id("name")} name="fullName" autoComplete="off" className={inputClass} value={d.fullName} onChange={(e) => set("fullName", e.target.value)} required aria-invalid={Boolean(error && !d.fullName)} />
      </Field>
      <Field label="Role / company" htmlFor={id("rc")}>
        <input id={id("rc")} autoComplete="off" className={inputClass} placeholder={mode === "telethon" ? "e.g. Finance Director, Corve & Tamar Foods" : "e.g. VP Engineering, Halden Analytics"} value={d.roleCompany} onChange={(e) => set("roleCompany", e.target.value)} />
      </Field>

      {mode === "telethon" ? (
        <>
          <Field label="University" htmlFor={id("uni")}>
            <input id={id("uni")} autoComplete="off" className={inputClass} value={d.university} onChange={(e) => set("university", e.target.value)} />
          </Field>
          <div className="grid grid-cols-[96px_1fr] gap-3">
            <Field label="Grad year" htmlFor={id("gy")}>
              <input id={id("gy")} inputMode="numeric" maxLength={4} autoComplete="off" className={`${inputClass} font-mono`} placeholder="2004" value={d.gradYear} onChange={(e) => set("gradYear", e.target.value.replace(/[^\d]/g, ""))} />
            </Field>
            <Field label="Subject" htmlFor={id("subj")}>
              <input id={id("subj")} autoComplete="off" className={inputClass} placeholder="e.g. BA Economics" value={d.subject} onChange={(e) => set("subject", e.target.value)} />
            </Field>
          </div>
        </>
      ) : (
        <Field label="LinkedIn URL" htmlFor={id("li")}>
          <input id={id("li")} type="url" autoComplete="off" className={`${inputClass} font-mono text-[12.5px]`} placeholder="https://www.linkedin.com/in/…" value={d.linkedinUrl} onChange={(e) => set("linkedinUrl", e.target.value)} />
        </Field>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Direct phone" htmlFor={id("ph")} hint="optional">
          <input id={id("ph")} type="tel" autoComplete="off" className={`${inputClass} font-mono text-[12.5px]`} value={d.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="Email" htmlFor={id("em")} hint="optional">
          <input id={id("em")} type="email" autoComplete="off" className={`${inputClass} text-[12.5px]`} value={d.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
      </div>

      <Field label="Disambiguation clue" htmlFor={id("clue")} hint="optional">
        <input id={id("clue")} autoComplete="off" className={inputClass} placeholder="City, previous employer, society…" value={d.clue} onChange={(e) => set("clue", e.target.value)} />
      </Field>

      <Field
        label="Paste Full LinkedIn Dump, Extension Export, or Notes (optional)"
        htmlFor={id("paste")}
        hint={<span className={cx(pasteLen > MAX_PASTE_CHARS && "text-warn")}>{pasteLen.toLocaleString("en-GB")} / {MAX_PASTE_CHARS.toLocaleString("en-GB")}</span>}
      >
        <textarea
          id={id("paste")}
          className={cx(textareaClass, "font-mono text-[12px]")}
          rows={expanded ? 16 : 4}
          value={d.pastedNotes}
          onChange={(e) => set("pastedNotes", e.target.value)}
          placeholder="Anything goes: a LinkedIn profile copied with Ctrl+A, a CRM record, your own notes."
          aria-describedby={id("paste-help")}
        />
        <div id={id("paste-help")} className="flex items-center justify-between text-[11.5px] text-slate">
          <span aria-live="polite">
            {pasteLen > MAX_PASTE_CHARS
              ? "Over the limit: the server keeps the first 30,000 characters and will tell you."
              : waterfallSummary || "Paste several extensions at once: contacts are merged and ranked."}
          </span>
          <button type="button" className="font-mono text-[11px] text-slate underline underline-offset-4 hover:text-ink" onClick={() => setExpanded((x) => !x)} aria-expanded={expanded} aria-controls={id("paste")}>
            {expanded ? "Collapse" : "Expand"}
          </button>
        </div>
        {collected && (
          <p role="status" className="rounded-sm border border-accent/40 bg-accent-soft px-2.5 py-1.5 text-[12px] text-ink">
            {collected}
          </p>
        )}
        {mode === "sdr" && <ExtensionCollector />}
      </Field>

      {error && (
        <p id={id("err")} role="alert" className="rounded-sm border border-danger-line bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <p className="min-w-0 truncate text-[11.5px] text-slate" title={offering || undefined}>
          {offering ? (
            <>
              {mode === "sdr" ? "Selling: " : "For: "}
              <span className="text-ink">{offering}</span>
            </>
          ) : mode === "sdr" ? (
            "Tip: add what you sell in Settings."
          ) : (
            "Tip: add your fund or campaign in Settings."
          )}
        </p>
        <Button type="submit" variant="primary" disabled={busy} className="shrink-0" aria-keyshortcuts="Control+Enter Meta+Enter">
          {busy ? "Researching…" : "Build dossier"}
          <span aria-hidden className="ml-1 flex items-center gap-0.5 opacity-80">
            <Kbd className="!border-accent-ink/30 !text-accent-ink">
              <ModKey />
            </Kbd>
            <Kbd className="!border-accent-ink/30 !text-accent-ink">↵</Kbd>
          </span>
        </Button>
      </div>
    </form>
  );
}
