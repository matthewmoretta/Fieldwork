"use client";

import { useState, type FormEvent } from "react";
import { FOOTPRINT_CATEGORIES, type CorporateFootprint, type Dossier } from "@/lib/schema";
import type { ProspectRecord } from "@/lib/client/types";
import { updateRecord, useStore } from "@/lib/client/store";
import { lookupCompaniesHouse } from "@/lib/client/api";
import { displaySourceDate, domainOf, formatUkDateTime, safeHref } from "@/lib/text";
import { Badge, Button, SectionHead, cx, inputClass } from "./ui";

const TONE_DOT = { watch: "bg-warn rotate-45", positive: "bg-accent rounded-full", neutral: "bg-hairline-strong rounded-full" } as const;

function Company({ c }: { c: CorporateFootprint }) {
  const co = c.company!;
  const active = co.status?.toLowerCase() === "active";
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <a href={safeHref(co.url)} target="_blank" rel="noopener noreferrer" className="font-serif text-[18px] leading-tight text-ink underline decoration-hairline-strong underline-offset-4 hover:decoration-current">
          {co.name}
        </a>
        {co.number && <span className="font-mono text-[11px] text-slate">No. {co.number}</span>}
        {co.status && <Badge tone={active ? "accent" : "danger"}>{co.status}</Badge>}
      </div>
      <p className="mt-1 text-[12.5px] text-slate">
        {[co.incorporatedOn && `Incorporated ${displaySourceDate(co.incorporatedOn)}`, co.city && `Registered in ${co.city}`].filter(Boolean).join(" · ")}
      </p>
      {co.sic.length > 0 && (
        <p className="mt-1 text-[12.5px] text-ink">
          {co.sic.map((s, i) => (
            <span key={s.code}>
              {i > 0 && <span className="text-slate"> · </span>}
              <span className="font-mono text-[11px] text-slate">SIC {s.code}</span> {s.label}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function Officer({ o }: { o: NonNullable<CorporateFootprint["officer"]> }) {
  const [all, setAll] = useState(false);
  const others = all ? o.otherActive : o.otherActive.slice(0, 2);
  return (
    <div className="rounded-sm border border-hairline bg-sunk px-3 py-2.5">
      <div className="label-caps mb-1">On the register</div>
      <p className="text-[13px] text-ink">
        <span className="font-semibold">{o.role}</span>
        {o.appointedOn && <span className="text-slate"> since {displaySourceDate(o.appointedOn)}</span>}
        {o.url && (
          <>
            {" "}
            <a href={safeHref(o.url)} target="_blank" rel="noopener noreferrer" className="font-mono text-[10.5px] text-accent-text underline decoration-hairline-strong underline-offset-2">
              [register]
            </a>
          </>
        )}
      </p>
      {o.otherActive.length > 0 && (
        <p className="mt-1 text-[12.5px] text-slate">
          Also active at{" "}
          {others.map((x, i) => (
            <span key={x.company}>
              {i > 0 && ", "}
              <span className="text-ink">{x.company}</span> ({x.role.toLowerCase()})
            </span>
          ))}
          {o.otherActive.length > 2 && (
            <button type="button" onClick={() => setAll((v) => !v)} className="ml-1 font-mono text-[11px] underline underline-offset-4 hover:text-ink" aria-expanded={all}>
              {all ? "fewer" : `+${o.otherActive.length - 2} more`}
            </button>
          )}
        </p>
      )}
    </div>
  );
}

function LookupForm({ rec, d }: { rec: ProspectRecord; d: Dossier }) {
  const [company, setCompany] = useState(d.company || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (company.trim().length < 2) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await lookupCompaniesHouse(company.trim(), d.name);
      if (!r.ok) setMsg(r.error.message);
      else if (!r.value) setMsg(`No Companies House match for “${company.trim()}”. Try the registered name (e.g. with “Ltd”).`);
      else updateRecord(rec.id, (x) => ({ dossier: x.dossier ? { ...x.dossier, corporate: r.value } : x.dossier }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <div className="flex gap-1.5">
        <label htmlFor="fw-ch-company" className="sr-only">
          Company to check on Companies House
        </label>
        <input id="fw-ch-company" className={cx(inputClass, "h-8 text-[12.5px]")} value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Registered company name" />
        <Button type="submit" size="sm" disabled={busy || company.trim().length < 2} className="!h-8">
          {busy ? "Checking…" : "Check Companies House"}
        </Button>
      </div>
      {msg && (
        <p role="status" className="text-[12px] text-warn">
          {msg}
        </p>
      )}
    </form>
  );
}

/**
 * "Corporate & OSINT Footprint": verified Companies House facts plus public
 * footprint finds (podcasts, own writing and code, commercial catalysts).
 * Everything here is verified, with a link; guesses stay in Facts vs inferences.
 */
export function CorporateCard({ rec, d }: { rec: ProspectRecord; d: Dossier }) {
  const hasKey = useStore((s) => Boolean(s.settings.companiesHouseKey || s.serverStatus?.hasServerCompaniesHouseKey));
  const c = d.corporate;
  const footprint = d.footprint ?? [];
  const telethon = d.mode === "telethon";
  if (telethon && !c && !footprint.length) return null;

  return (
    <div className="rounded-md border border-hairline bg-sheet p-6">
      <SectionHead
        index="03"
        title="Corporate & OSINT footprint"
        aside={<span className="font-mono text-[10.5px] text-slate">verified · linked</span>}
      />
      {telethon && <p className="mb-3 text-[12px] italic text-slate">Caller-only background for tone and ask size. Don&apos;t mention directorships or filings on the call.</p>}

      <div className="flex flex-col gap-4">
        {c?.company ? (
          <>
            <Company c={c} />
            {c.officer && <Officer o={c.officer} />}
            {c.signals.length > 0 && (
              <div>
                <div className="label-caps mb-1.5">Filing & commercial signals</div>
                <ul className="flex flex-col gap-2">
                  {c.signals.map((s, i) => (
                    <li key={i} className="flex gap-2.5 text-[13px] leading-snug">
                      <span aria-hidden className={cx("mt-[6px] h-1.5 w-1.5 shrink-0", TONE_DOT[s.tone])} />
                      <span className="min-w-0">
                        <span className="font-semibold text-ink">{s.label}</span>
                        {s.date && <span className="font-mono text-[10.5px] text-slate"> · {displaySourceDate(s.date)}</span>}
                        {s.tone === "watch" && <span className="sr-only"> (watch out)</span>}
                        <span className="block text-slate">
                          {s.detail}{" "}
                          {s.url && (
                            <a href={safeHref(s.url)} target="_blank" rel="noopener noreferrer" className="font-mono text-[10.5px] text-accent-text underline decoration-hairline-strong underline-offset-2">
                              [{domainOf(s.url).replace("find-and-update.company-information.service.gov.uk", "Companies House")}]
                            </a>
                          )}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          !telethon && (
            <div className="rounded-sm border border-dashed border-hairline-strong p-3">
              <p className="mb-2 text-[12.5px] text-slate">
                {hasKey ? "No Companies House record attached yet." : "No Companies House record found by web search. Add a free API key in Settings for status, filings, charges and directorships."}
              </p>
              {hasKey && <LookupForm rec={rec} d={d} />}
            </div>
          )
        )}

        {footprint.length > 0 && (
          <div>
            <div className="label-caps mb-1.5">Public footprint</div>
            <ul className="flex flex-col gap-2.5">
              {FOOTPRINT_CATEGORIES.flatMap((cat) =>
                footprint
                  .filter((f) => f.category === cat)
                  .map((f, i) => (
                    <li key={`${cat}-${i}`} className="text-[13px] leading-snug">
                      <span className="mr-1.5 font-mono text-[10px] uppercase tracking-wide text-slate">{cat}</span>
                      <a href={safeHref(f.sourceUrl)} target="_blank" rel="noopener noreferrer" className="font-medium text-ink underline decoration-hairline-strong underline-offset-2 hover:decoration-current">
                        {f.title}
                      </a>
                      {f.stale && (
                        <Badge tone="warn" className="ml-1.5">
                          12m+
                        </Badge>
                      )}
                      {f.detail && <span className="block text-slate">{f.detail}</span>}
                      <span className="block font-mono text-[10.5px] text-slate">
                        {domainOf(f.sourceUrl)}
                        {f.sourceDate ? ` · ${displaySourceDate(f.sourceDate)}` : ""}
                      </span>
                    </li>
                  )),
              )}
            </ul>
          </div>
        )}
      </div>

      {c && (
        <p className="mt-4 border-t border-hairline pt-2 font-mono text-[10.5px] text-slate">
          {c.source === "companies-house-api" ? `Source: Companies House API · ${formatUkDateTime(c.retrievedAt)}` : "Source: Companies House pages found by web search"}
          {c.notes.length > 0 && <span className="block font-sans text-[11.5px]">{c.notes.join(" ")}</span>}
        </p>
      )}
    </div>
  );
}
