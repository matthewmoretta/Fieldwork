"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deriveContext, resolveContacts, type LineStatus, type OverseerContact, type OverseerResult } from "@/lib/overseer";
import type { ProspectRecord } from "@/lib/client/types";
import { dbConfigured, getState, isDemo, isPublicVisitor, updateRecord, useStore } from "@/lib/client/store";
import { enrichContact } from "@/lib/client/api";
import { demoEnrichment } from "@/lib/fixtures/demoEnrichment";
import { Badge, Button, CopyButton, Spinner, cx } from "./ui";

const SHOW = 5;

const STATUS_TONE: Record<LineStatus, "accent" | "neutral" | "warn" | "danger"> = {
  "Direct Mobile": "accent",
  "Direct Line": "neutral",
  "MX Verified": "accent",
  Unverified: "neutral",
  "Personal email": "neutral",
  "Catch-all": "warn",
  Switchboard: "neutral",
  "Generic inbox": "neutral",
  Undeliverable: "danger",
  "Do not call": "danger",
};

function Row({ c, n, top }: { c: OverseerContact; n: number; top: boolean }) {
  const muted = c.status === "Switchboard" || c.status === "Generic inbox" || c.status === "Undeliverable" || c.status === "Do not call";
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span aria-hidden className="w-4 text-[11px] text-slate tabular">
          {String(n).padStart(2, "0")}
        </span>
        <span className={cx("inline-flex items-center rounded-sm border bg-sheet", top ? "border-accent" : "border-hairline-strong", muted && "opacity-75")}>
          <a href={c.href} className="flex h-8 items-center gap-2 px-2.5 font-mono text-[12.5px] text-ink hover:text-accent-text" aria-label={`${c.type === "phone" ? "Call" : "Email"} ${c.display}, ${c.status}${c.override ? ", evidence override" : ""}`}>
            <span className="label-caps">{c.type === "phone" ? (c.kind === "mobile" ? "Mob" : "Tel") : "Email"}</span>
            <span className={cx(c.status === "Undeliverable" && "line-through decoration-1")}>{c.display}</span>
            {c.ext && <span className="text-slate">ext {c.ext}</span>}
          </a>
          <span className="h-5 w-px bg-hairline" aria-hidden />
          <CopyButton text={c.ext ? `${c.display} ext ${c.ext}` : c.display} what={c.display} className="!h-8" />
        </span>
        {c.override && (
          <Badge tone="accent" className="!border-accent !bg-accent !text-accent-ink">
            Evidence Override
          </Badge>
        )}
        <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge>
        <span className="text-[11px] text-slate" title={c.evidence.map((e) => `${e.provider} (${e.channel})`).join(", ")}>
          {c.providers.join(" + ")}
        </span>
      </div>
      {(c.override || c.flags.length > 0) && (
        <p className="ml-[26px] mt-1 text-[11.5px] leading-snug">
          {c.override && <span className="text-ink">{c.override}</span>}
          {c.flags
            .filter((f) => !c.override || !f.includes("previous"))
            .map((f) => (
              <span key={f} className="ml-1.5 text-warn first:ml-0">
                ⚑ {f}
              </span>
            ))}
        </p>
      )}
    </li>
  );
}

/**
 * The Evidence-Weighted Contact Overseer, in the dossier header. Starts from
 * the paste straight away, then asks the server for MX checks (free) and, when
 * the rules leave a real conflict, an AI cross-check. Databases are queried
 * only when you press the button (or with auto-enrich on), because they spend credits.
 */
export function ContactWaterfall({ rec }: { rec: ProspectRecord }) {
  const demo = useStore((s) => isDemo(s));
  const visitor = useStore((s) => isPublicVisitor(s));
  // Select a string, not a fresh array: useSyncExternalStore needs a stable snapshot.
  const dbList = useStore((s) => dbConfigured(s).join(","));
  const dbs = useMemo(() => (dbList ? dbList.split(",") : []), [dbList]);
  const autoEnrich = useStore((s) => s.settings.autoEnrich);
  const [busy, setBusy] = useState<false | "light" | "databases">(false);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const started = useRef<string | null>(null);

  const local: OverseerResult = useMemo(
    () =>
      resolveContacts({
        paste: { text: rec.input.pastedNotes ?? "", manualPhone: rec.input.phone ?? "", manualEmail: rec.input.email ?? "" },
        osint: rec.dossier?.osintContacts ?? [],
        context: deriveContext({ company: rec.dossier?.company ?? null, location: rec.dossier?.corporate?.company?.city ?? null, pastedText: rec.input.pastedNotes ?? "" }, []),
      }),
    [rec.input.pastedNotes, rec.input.phone, rec.input.email, rec.dossier],
  );
  const enrichment = rec.enrichment ?? null;
  const result = enrichment?.result ?? local;

  async function run(useDatabases: boolean) {
    setBusy(useDatabases ? "databases" : "light");
    setError(null);
    try {
      if (isDemo(getState())) {
        await new Promise((r) => setTimeout(r, useDatabases ? 900 : 200));
        updateRecord(rec.id, { enrichment: demoEnrichment(rec, useDatabases) });
        return;
      }
      if (isPublicVisitor(getState())) return; // contact checks and databases are owner-only
      const r = await enrichContact(rec, useDatabases);
      if (r.ok) updateRecord(rec.id, { enrichment: r.value });
      else setError(r.error.message);
    } finally {
      setBusy(false);
    }
  }

  // First view of a dossier: free checks (MX, AI only on conflicts), plus databases if auto-enrich is on.
  useEffect(() => {
    if (rec.enrichment || !rec.dossier || started.current === rec.id || (visitor && !demo)) return;
    const anything = local.contacts.length > 0 || (autoEnrich && dbs.length > 0);
    if (!anything) return;
    // Deferred (not synchronous) and only marked as started when it actually fires,
    // so React's strict-mode double effect can't swallow it.
    const t = setTimeout(() => {
      if (started.current === rec.id) return;
      started.current = rec.id;
      void run(Boolean(autoEnrich && dbs.length));
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per prospect
  }, [rec.id, rec.dossier, rec.enrichment]);

  const contacts = result.contacts;
  const shown = all ? contacts : contacts.slice(0, SHOW);
  const canQueryDbs = demo || (!visitor && dbs.length > 0);

  return (
    <section aria-label="Contact waterfall" className="mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="label-caps">Contact waterfall · Overseer</h2>
        <div className="flex items-center gap-2">
          {busy && (
            <span className="flex items-center gap-1.5 text-[11px] text-slate" aria-live="polite">
              <Spinner /> {busy === "databases" ? "checking databases…" : "checking…"}
            </span>
          )}
          {canQueryDbs && !busy && (
            <Button size="sm" onClick={() => void run(true)} title="Queries your B2B databases. This spends their credits.">
              {enrichment?.usedDatabases ? "Re-check databases" : demo ? "Check databases (sample)" : `Check ${dbs.join(", ")}`}
            </Button>
          )}
        </div>
      </div>

      {enrichment?.usedDatabases && enrichment.databases.length > 0 && (
        <p className="mt-1 text-[11px] text-slate">
          {enrichment.databases.map((d, i) => (
            <span key={d.source}>
              {i > 0 && " · "}
              <span className={cx(d.status === "ok" ? "text-accent-text" : d.status === "error" ? "text-danger" : "text-slate")} title={d.message}>
                {d.source} {d.status === "ok" ? `✓ ${d.found}` : d.status === "not-configured" ? "–" : d.status === "no-match" ? "no match" : d.status === "skipped" ? "skipped" : "error"}
              </span>
            </span>
          ))}
          {enrichment.demo && " · sample data"}
        </p>
      )}

      {(result.reasoning.phone || result.reasoning.email) && (
        <div className="mt-2 rounded-sm border-l-2 border-accent bg-accent-soft/50 px-3 py-2 text-[12px] leading-snug text-ink">
          <div className="label-caps mb-0.5 flex items-center gap-2 !text-accent-text">
            Overseer reasoning {result.aiChecked && <Badge tone="neutral">AI cross-checked</Badge>}
          </div>
          {result.reasoning.phone && (
            <p>
              <span className="font-semibold">Phone:</span> {result.reasoning.phone}
            </p>
          )}
          {result.reasoning.email && (
            <p>
              <span className="font-semibold">Email:</span> {result.reasoning.email}
            </p>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-[12px] text-warn">{error}</p>}

      {contacts.length === 0 ? (
        <p className="mt-2 text-[12px] text-slate">No phone or email yet. Paste extension output, use the collector bookmarklet, or {canQueryDbs ? "check your databases" : "add a B2B database key in Settings"}.</p>
      ) : (
        <ol className="mt-1 flex flex-col divide-y divide-hairline">
          {shown.map((c, i) => (
            <Row key={c.id} c={c} n={i + 1} top={c.id === result.topPhoneId || c.id === result.topEmailId} />
          ))}
        </ol>
      )}
      {contacts.length > SHOW && (
        <button type="button" onClick={() => setAll((x) => !x)} className="mt-1 text-[11px] font-medium text-slate transition-colors hover:text-ink" aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${contacts.length}`}
        </button>
      )}
    </section>
  );
}
