"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { Dossier as DossierT } from "@/lib/schema";
import type { ProspectRecord, Status } from "@/lib/client/types";
import { STATUSES } from "@/lib/client/types";
import { isDemo, nextProspectId, setActive, setStatus, updateRecord, useStore } from "@/lib/client/store";
import { researchRecord } from "@/lib/client/runner";
import { displaySourceDate, domainOf, formatUkDateTime, safeHref } from "@/lib/text";
import { Badge, Button, CopyButton, Kbd, SectionHead, Spinner, cx, inputClass } from "./ui";
import { StatusTag } from "./QueueList";
import { Scripts } from "./Scripts";
import { Objections } from "./Objections";
import { Debrief } from "./Debrief";
import { MODE_LABEL } from "./Header";
import { ErrorBoundary } from "./ErrorBoundary";

export function DossierPanel() {
  const records = useStore((s) => s.records);
  const activeId = useStore((s) => s.activeId);
  const rec = useMemo(() => records.find((r) => r.id === activeId) ?? null, [records, activeId]);
  const hasNext = useStore((s) => s.records.length > 1);

  return (
    <section aria-label="Dossier" className="min-w-0 bg-paper">
      <div className="mx-auto w-full max-w-[1040px] px-4 py-5 min-[900px]:px-8 min-[900px]:py-7">
        {rec && (
          <div className="sticky top-0 z-20 -mx-4 mb-4 flex items-center justify-between gap-3 border-b border-hairline bg-paper/95 px-4 py-2 backdrop-blur min-[900px]:top-14 min-[900px]:-mx-8 min-[900px]:px-8">
            <nav aria-label="Dossier sections" className="flex min-w-0 items-center gap-3 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-slate sm:gap-4">
              {rec.dossier && (
                <>
                  <a href="#before" className="hover:text-ink">
                    A · Before
                  </a>
                  <a href="#scripts" className="hover:text-ink">
                    Scripts
                  </a>
                  <a href="#during" className="hover:text-ink">
                    B · During
                  </a>
                  <a href="#after" className="hover:text-ink">
                    C · After
                  </a>
                </>
              )}
            </nav>
            <Button
              size="sm"
              onClick={() => {
                const id = nextProspectId();
                if (id) setActive(id);
              }}
              disabled={!hasNext}
              aria-keyshortcuts="ArrowRight"
            >
              Next prospect → <Kbd decorative>→</Kbd>
            </Button>
          </div>
        )}
        <ErrorBoundary resetKey={rec ? `${rec.id}:${rec.updatedAt}` : null}>
          {!rec ? <EmptyState /> : rec.status === "Researching" ? <Researching rec={rec} /> : rec.dossier ? <Dossier rec={rec} dossier={rec.dossier} /> : <FailedOrQueued rec={rec} />}
        </ErrorBoundary>
      </div>
    </section>
  );
}

/* --------------------------------- states -------------------------------- */

function EmptyState() {
  const demo = useStore((s) => isDemo(s));
  const mode = useStore((s) => s.mode);
  return (
    <div className="rounded-md border border-hairline bg-sheet px-8 py-12 min-[900px]:px-12">
      <div className="label-caps mb-6 flex justify-between">
        <span>{MODE_LABEL[mode].title}</span>
        <span className="font-mono normal-case tracking-normal">Dossier · blank</span>
      </div>
      <h1 className="max-w-[18ch] font-serif text-[40px] leading-[1.02] tracking-[-0.01em] text-ink">Thirty seconds of reading before every dial.</h1>
      <p className="mt-4 max-w-[56ch] text-[14.5px] leading-relaxed text-slate">
        {mode === "telethon"
          ? "Enter an alumnus or alumna on the left. Fieldwork reads their record, does light public research, and gives you an opener, rapport questions and a gentle route into the ask."
          : "Enter a buyer on the left. Fieldwork finds recent, verifiable signals and writes a permission-based opener, a short cold email and a LinkedIn note."}
      </p>
      <ol className="mt-10 grid gap-px overflow-hidden rounded-sm border border-hairline bg-hairline sm:grid-cols-3">
        {[
          ["A", "Before the call", "Identity check, snapshot, three ranked hooks, landmines and scripts."],
          ["B", "During the call", "Four objection pivots, ready instantly. Press 1–4."],
          ["C", "After the call", "Rough notes in, clean CRM notes and a follow-up out."],
        ].map(([k, t, d]) => (
          <li key={k} className="bg-sheet p-4">
            <div className="font-mono text-[11px] text-slate">{k}</div>
            <div className="mt-1 font-serif text-[18px] text-ink">{t}</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-slate">{d}</p>
          </li>
        ))}
      </ol>
      {demo && <p className="mt-6 text-[12.5px] text-slate">Demo Mode is on: lookups return sample dossiers for fictional people, so everything works without an API key. Try “Fill an example”.</p>}
    </div>
  );
}

function Researching({ rec }: { rec: ProspectRecord }) {
  return (
    <div className="rounded-md border border-hairline bg-sheet p-8" aria-busy="true">
      <div className="label-caps mb-4 flex items-center gap-2">
        <Spinner /> Researching{rec.attempts > 1 ? " · retry" : ""}
      </div>
      <h1 className="font-serif text-[34px] leading-tight text-ink">{rec.input.fullName}</h1>
      <p className="mt-1 text-[14px] text-slate">{rec.input.roleCompany}</p>
      <p className="mt-6 max-w-[60ch] text-[13px] leading-relaxed text-slate">Checking identity anchors, running up to five anchored searches and verifying every link against the real results. This usually takes 20–45 seconds.</p>
      <div className="mt-8 space-y-3" aria-hidden>
        {[80, 95, 60, 88].map((w, i) => (
          <div key={i} className="h-3 rounded-xs bg-sunk fw-pulse" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />
        ))}
      </div>
    </div>
  );
}

function FailedOrQueued({ rec }: { rec: ProspectRecord }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className={cx("rounded-md border p-8", rec.status === "Failed" ? "border-danger-line bg-sheet" : "border-hairline bg-sheet")}>
      <div className="mb-3 flex items-center gap-2">
        <StatusTag status={rec.status} />
      </div>
      <h1 className="font-serif text-[34px] leading-tight text-ink">{rec.input.fullName}</h1>
      <p className="mt-1 text-[14px] text-slate">{rec.input.roleCompany}</p>
      {rec.error ? (
        <p role="alert" className="mt-5 max-w-[64ch] rounded-sm border border-danger-line bg-danger-soft px-3 py-2 text-[13px] text-danger">
          {rec.error.message}
        </p>
      ) : (
        <p className="mt-5 text-[13px] text-slate">Not researched yet.</p>
      )}
      <div className="mt-5 flex gap-2">
        <Button
          variant="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await researchRecord(rec.id, { retry: false });
            } finally {
              setBusy(false);
            }
          }}
        >
          {rec.status === "Failed" ? "Try again" : "Research now"}
        </Button>
        <Button variant="ghost" onClick={() => setStatus(rec.id, "Skip")}>
          Skip
        </Button>
      </div>
    </div>
  );
}

/* --------------------------------- dossier ------------------------------- */

const CONF_TONE = { High: "accent", Medium: "warn", Low: "danger" } as const;

function Dossier({ rec, dossier: d }: { rec: ProspectRecord; dossier: DossierT }) {
  const [clue, setClue] = useState("");
  const [rerunning, setRerunning] = useState(false);
  const phone = rec.input.phone;
  const email = rec.input.email;
  const low = d.identityConfidence === "Low";

  async function rerun(e: FormEvent) {
    e.preventDefault();
    if (!clue.trim()) return;
    const merged = [rec.input.clue, clue.trim()].filter(Boolean).join("; ");
    updateRecord(rec.id, { input: { ...rec.input, clue: merged } });
    setClue("");
    setRerunning(true);
    try {
      await researchRecord(rec.id, { retry: false });
    } finally {
      setRerunning(false);
    }
  }

  const warnings: { tone: "warn" | "danger" | "neutral"; text: string }[] = [];
  d.meta.notes.forEach((n) => warnings.push({ tone: d.meta.demo ? "warn" : "neutral", text: n }));
  if (d.meta.truncatedInput) warnings.push({ tone: "warn", text: `Your paste was ${d.meta.truncatedInput.originalChars.toLocaleString("en-GB")} characters, so only the first ${d.meta.truncatedInput.keptChars.toLocaleString("en-GB")} were used.` });
  if (d.meta.downgradedFacts) warnings.push({ tone: "warn", text: `${d.meta.downgradedFacts} “fact${d.meta.downgradedFacts > 1 ? "s" : ""}” cited a link that wasn't in the real search results, so ${d.meta.downgradedFacts > 1 ? "they were" : "it was"} moved to inferences.` });
  if (d.meta.strippedHookLinks) warnings.push({ tone: "warn", text: `${d.meta.strippedHookLinks} hook link${d.meta.strippedHookLinks > 1 ? "s" : ""} couldn't be verified and ${d.meta.strippedHookLinks > 1 ? "were" : "was"} removed.` });
  if (d.meta.bannedPhrases.length)
    warnings.push({ tone: "danger", text: `Banned phrase${d.meta.bannedPhrases.length > 1 ? "s" : ""} slipped through: ${d.meta.bannedPhrases.map((b) => `“${b.phrase}” in ${b.field}`).join("; ")}. Edit before using.` });
  if (d.meta.repaired) warnings.push({ tone: "neutral", text: "The response needed an automatic format repair; double-check the details." });

  return (
    <article className="fw-in flex flex-col gap-6" aria-labelledby="dossier-name">
      {/* ------------------------------ header ------------------------------ */}
      <header className="rounded-md border border-hairline bg-sheet">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-6 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="label-caps">{MODE_LABEL[d.mode].title}</span>
            <span className="text-hairline-strong" aria-hidden>
              /
            </span>
            <Badge>{d.careerStage}</Badge>
            {d.meta.demo && <Badge tone="warn">Sample</Badge>}
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[10.5px] text-slate" title="When this dossier was generated">
              {formatUkDateTime(d.meta.generatedAt)}
              {d.meta.searchCount ? ` · ${d.meta.searchCount} search${d.meta.searchCount > 1 ? "es" : ""}` : ""}
            </span>
            <label className="sr-only" htmlFor="fw-status">
              Status
            </label>
            <select
              id="fw-status"
              value={rec.status}
              onChange={(e) => setStatus(rec.id, e.target.value as Status)}
              className="h-7 rounded-xs border border-hairline-strong bg-sheet px-1.5 font-mono text-[11px] uppercase text-ink"
            >
              {STATUSES.filter((s) => s !== "Researching" && s !== "Queued").map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-6 px-6 pb-6 pt-5 lg:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <h1 id="dossier-name" className="font-serif text-[40px] leading-[1.02] tracking-[-0.015em] text-ink">
              {d.name}
            </h1>
            <p className="mt-1.5 text-[15px] text-slate">{[d.currentRole, d.company].filter(Boolean).join(" · ")}</p>
            {(phone || email) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {phone && <ContactPill href={`tel:${phone.replace(/[^\d+]/g, "")}`} value={phone} label="Phone" />}
                {email && <ContactPill href={`mailto:${encodeURIComponent(email).replace("%40", "@")}`} value={email} label="Email" />}
              </div>
            )}
          </div>
          <div className="flex min-w-[240px] max-w-[320px] flex-col gap-2 lg:border-l lg:border-hairline lg:pl-6">
            <div className="label-caps">Identity confidence</div>
            <div className="flex items-center gap-2">
              <Badge tone={CONF_TONE[d.identityConfidence]} className="!h-6 !px-2 !text-[11.5px]">
                {d.identityConfidence}
              </Badge>
            </div>
            <p className="text-[12.5px] leading-snug text-slate">{d.identityReason}</p>
            <form onSubmit={rerun} className="mt-1 flex gap-1.5">
              <label htmlFor="fw-clue" className="sr-only">
                Wrong person? Add clue and re-run
              </label>
              <input id="fw-clue" className={cx(inputClass, "h-7 text-[12px]")} placeholder="Wrong person? Add clue…" value={clue} onChange={(e) => setClue(e.target.value)} />
              <Button type="submit" size="sm" disabled={!clue.trim() || rerunning}>
                {rerunning ? "…" : "Re-run"}
              </Button>
            </form>
          </div>
        </div>

        {low && (
          <div role="alert" className="mx-6 mb-6 rounded-sm border border-danger-line bg-danger-soft px-4 py-3 text-[13px] leading-relaxed text-danger">
            <strong className="font-semibold">Low identity confidence.</strong> This may not be the right person. The scripts avoid personal claims; don&apos;t mention anything from the hooks unless the prospect confirms it. Add a clue above and re-run.
          </div>
        )}
        {warnings.length > 0 && (
          <ul className="mx-6 mb-6 flex flex-col gap-1.5">
            {warnings.map((w, i) => (
              <li
                key={i}
                className={cx(
                  "rounded-sm border px-3 py-2 text-[12.5px] leading-snug",
                  w.tone === "warn" && "border-warn-line bg-warn-soft text-warn",
                  w.tone === "danger" && "border-danger-line bg-danger-soft text-danger",
                  w.tone === "neutral" && "border-hairline bg-sunk text-slate",
                )}
              >
                {w.text}
              </li>
            ))}
          </ul>
        )}
      </header>

      {/* --------------------------- A. Before ------------------------------ */}
      <div id="before" className="scroll-mt-28">
        <div className="mb-3 flex items-baseline gap-3">
          <span className="font-mono text-[11px] text-slate">A</span>
          <h2 className="font-serif text-[24px] italic leading-none text-ink">Before the call</h2>
          <span className="font-mono text-[11px] text-slate">the 30-second brief</span>
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            <div className="rounded-md border border-hairline bg-sheet p-6">
              <SectionHead index="01" title="15-second snapshot" aside={<CopyButton text={d.snapshot} what="snapshot" />} />
              <p className="font-serif text-[19px] leading-[1.45] text-ink">{d.snapshot}</p>
            </div>

            <div className="rounded-md border border-hairline bg-sheet p-6">
              <SectionHead index="02" title="Top 3 conversation hooks" aside={<span className="font-mono text-[10.5px] text-slate">strongest first</span>} />
              <ol className="flex flex-col divide-y divide-hairline">
                {d.hooks.map((h) => (
                  <li key={h.rank} className="flex gap-4 py-3.5 first:pt-0 last:pb-0">
                    <span aria-hidden className="font-serif text-[28px] leading-none text-hairline-strong tabular">{h.rank}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={h.type === "Business Trigger" ? "neutral" : "accent"}>{h.type}</Badge>
                        {h.stale && <Badge tone="warn">Possibly stale · 12m+</Badge>}
                      </div>
                      <h4 className="mt-1.5 text-[15px] font-semibold leading-snug text-ink">{h.headline}</h4>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-slate">{h.detail}</p>
                      <p className="mt-1.5 font-mono text-[11px] text-slate">
                        {h.sourceUrl ? (
                          <>
                            <a href={safeHref(h.sourceUrl)} target="_blank" rel="noopener noreferrer" className="text-accent-text underline decoration-hairline-strong underline-offset-2 hover:decoration-current">
                              {h.sourceTitle || domainOf(h.sourceUrl)}
                            </a>
                            <span> · {domainOf(h.sourceUrl)}</span>
                            {h.sourceDate && <span> · {displaySourceDate(h.sourceDate)}</span>}
                          </>
                        ) : (
                          <span>{h.sourceTitle || "No verified link"}</span>
                        )}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <div className="rounded-md border border-hairline bg-sheet p-6">
              <SectionHead index="03" title="Landmines & tone" aside={<span className="font-mono text-[10.5px] text-slate">what not to say</span>} />
              {d.landmines.sensitivities.length > 0 && (
                <ul className="mb-4 flex flex-col gap-2">
                  {d.landmines.sensitivities.map((s, i) => (
                    <li key={i} className="flex gap-2.5 text-[13.5px] leading-snug text-ink">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rotate-45 bg-warn" aria-hidden />
                      {s}
                    </li>
                  ))}
                </ul>
              )}
              <div className="label-caps mb-1">Tone</div>
              <p className="mb-4 text-[13.5px] leading-relaxed text-ink">{d.landmines.toneAdvice}</p>
              <div className="rounded-sm border border-dashed border-hairline-strong bg-sunk px-3 py-2.5">
                <div className="label-caps mb-1">{d.mode === "telethon" ? "Suggested ask · caller only" : "Right-sized ask"}</div>
                <p className="text-[13.5px] leading-snug text-ink">{d.landmines.askSuggestion}</p>
                {d.mode === "telethon" && !/not to be read out/i.test(d.landmines.askSuggestion) && <p className="mt-1 text-[11.5px] text-slate">A suggestion for you, not something to read out.</p>}
              </div>
            </div>

            <FactsAndInferences d={d} />
          </div>
        </div>

        <div id="scripts" className="mt-6 scroll-mt-28">
          <Scripts rec={rec} d={d} />
        </div>
      </div>

      {/* --------------------------- B. During ------------------------------ */}
      <div id="during" className="scroll-mt-28">
        <Objections d={d} />
      </div>

      {/* --------------------------- C. After ------------------------------- */}
      <div id="after" className="scroll-mt-28">
        <Debrief rec={rec} />
      </div>

      <SourceList d={d} />
    </article>
  );
}

function ContactPill({ href, value, label }: { href: string; value: string; label: string }) {
  return (
    <span className="inline-flex items-center rounded-sm border border-hairline-strong bg-sheet">
      <a href={href} className="flex h-8 items-center gap-2 px-2.5 font-mono text-[12.5px] text-ink hover:text-accent-text" aria-label={`${label}: ${value}`}>
        <span className="text-[10px] uppercase tracking-wide text-slate">{label}</span>
        {value}
      </a>
      <span className="h-5 w-px bg-hairline" aria-hidden />
      <CopyButton text={value} label="Copy" what={label.toLowerCase()} className="!h-8" />
    </span>
  );
}

function FactsAndInferences({ d }: { d: DossierT }) {
  return (
    <div className="rounded-md border border-hairline bg-sheet p-6">
      <SectionHead index="04" title="Facts vs inferences" />
      <div className="label-caps mb-1.5 !text-accent-text">Verified</div>
      {d.verifiedFacts.length ? (
        <ul className="mb-4 flex flex-col gap-2">
          {d.verifiedFacts.map((f, i) => (
            <li key={i} className="text-[13px] leading-snug text-ink">
              {f.fact}{" "}
              {f.sourceUrl === "pasted-notes" ? (
                <span className="font-mono text-[10.5px] text-slate">[your notes]</span>
              ) : (
                <a href={safeHref(f.sourceUrl)} target="_blank" rel="noopener noreferrer" className="font-mono text-[10.5px] text-accent-text underline decoration-hairline-strong underline-offset-2">
                  [{domainOf(f.sourceUrl)}
                  {f.sourceDate ? ` · ${displaySourceDate(f.sourceDate)}` : ""}]
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-4 text-[13px] text-slate">No verified facts. Treat everything as unconfirmed.</p>
      )}
      <div className="label-caps mb-1.5">Educated inferences</div>
      {d.inferences.length ? (
        <ul className="flex flex-col gap-2">
          {d.inferences.map((f, i) => (
            <li key={i} className="text-[13px] leading-snug text-slate">
              <span className="mr-1 font-mono text-[10px] uppercase tracking-wide">Inference:</span>
              <span className="text-ink">{f.inference}</span> <span className="italic">({f.basis})</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-slate">None.</p>
      )}
    </div>
  );
}

function SourceList({ d }: { d: DossierT }) {
  if (!d.meta.sources.length) return null;
  return (
    <details className="rounded-md border border-hairline bg-sheet px-6 py-4 text-[12.5px]">
      <summary className="label-caps cursor-pointer select-none">All search results seen ({d.meta.sources.length})</summary>
      <ul className="mt-3 flex flex-col gap-1.5">
        {d.meta.sources.map((s) => (
          <li key={s.url} className="flex gap-2">
            <span className="w-24 shrink-0 font-mono text-[10.5px] text-slate">{s.pageAge ? displaySourceDate(s.pageAge) : "undated"}</span>
            <a href={safeHref(s.url)} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-ink underline decoration-hairline-strong underline-offset-2 hover:decoration-current">
              {s.title || s.url}
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11.5px] text-slate">Model: {d.meta.model}. Every link shown above was checked against these results.</p>
    </details>
  );
}
