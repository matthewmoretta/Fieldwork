"use client";

import { useEffect, useMemo, useState } from "react";
import { buildWaterfall, TIER_LABEL, type Contact } from "@/lib/contacts";
import type { ProspectRecord } from "@/lib/client/types";
import { verifyContacts, type MxResultClient } from "@/lib/client/api";
import { Badge, CopyButton, cx } from "./ui";

const SHOW = 4;

function MxNote({ mx }: { mx: MxResultClient | undefined }) {
  if (!mx) return <span className="font-mono text-[10.5px] text-slate">checking domain…</span>;
  const tone =
    mx.status === "valid"
      ? "text-accent-text"
      : mx.status === "reserved"
        ? "text-slate"
        : mx.status === "no-domain" || mx.status === "no-mail" || mx.status === "invalid"
          ? "text-danger"
          : "text-warn";
  const short =
    mx.status === "valid" ? "MX ✓" : mx.status === "reserved" ? "demo domain" : mx.status === "no-mx-a-only" ? "no MX record" : mx.status === "timeout" ? "MX check timed out" : mx.status === "error" ? "MX unchecked" : "won't deliver";
  return (
    <span className={cx("font-mono text-[10.5px]", tone)} title={mx.message}>
      {short}
      {mx.suggestion && <span className="ml-1 font-sans text-[11.5px]">· did you mean {mx.suggestion}?</span>}
    </span>
  );
}

function Row({ c, n, mx }: { c: Contact; n: number; mx?: MxResultClient }) {
  const consensus = c.tier === "consensus";
  const generic = c.tier === "switchboard";
  return (
    <li className="flex flex-wrap items-center gap-x-2.5 gap-y-1 py-1.5">
      <span aria-hidden className="w-4 font-mono text-[10.5px] text-slate tabular">
        {String(n).padStart(2, "0")}
      </span>
      <span className={cx("inline-flex items-center rounded-sm border bg-sheet", consensus ? "border-accent/60" : "border-hairline-strong", generic && "opacity-80")}>
        <a href={c.href} className="flex h-8 items-center gap-2 px-2.5 font-mono text-[12.5px] text-ink hover:text-accent-text" aria-label={`${c.type === "phone" ? "Call" : "Email"} ${c.display}, ${TIER_LABEL[c.tier]}`}>
          <span className="text-[10px] uppercase tracking-wide text-slate">{c.type === "phone" ? (c.kind === "mobile" ? "Mob" : "Tel") : "Email"}</span>
          {c.display}
          {c.ext && <span className="text-slate">ext {c.ext}</span>}
        </a>
        <span className="h-5 w-px bg-hairline" aria-hidden />
        <CopyButton text={c.ext ? `${c.display} ext ${c.ext}` : c.display} what={c.display} className="!h-8" />
      </span>
      <Badge tone={consensus ? "accent" : "neutral"} className={cx(generic && "opacity-75")}>
        {TIER_LABEL[c.tier]}
      </Badge>
      <span className="font-mono text-[10.5px] text-slate" title={`Seen ${c.occurrences} time${c.occurrences === 1 ? "" : "s"}`}>
        {c.sources.join(" · ")}
      </span>
      {c.type === "email" && <MxNote mx={mx} />}
    </li>
  );
}

/**
 * Ranked, deduplicated contacts from everything pasted (Apollo, Lusha, Kaspr,
 * LinkedIn…) plus the manual phone and email fields. Highest-probability direct
 * line first.
 */
export function ContactWaterfall({ rec }: { rec: ProspectRecord }) {
  const contacts = useMemo(
    () => buildWaterfall({ text: rec.input.pastedNotes ?? "", manualPhone: rec.input.phone ?? "", manualEmail: rec.input.email ?? "" }),
    [rec.input.pastedNotes, rec.input.phone, rec.input.email],
  );
  const emails = useMemo(() => contacts.filter((c) => c.type === "email").map((c) => c.value), [contacts]);
  const [mx, setMx] = useState<Record<string, MxResultClient>>({});
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!emails.length) return;
    let live = true;
    verifyContacts(emails)
      .then((r) => {
        if (live) setMx(r);
      })
      .catch(() => {
        /* the waterfall still works without the MX check */
      });
    return () => {
      live = false;
    };
  }, [emails]);

  if (!contacts.length) return null;
  const shown = all ? contacts : contacts.slice(0, SHOW);

  return (
    <section aria-label="Contact waterfall" className="mt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="label-caps">Contact waterfall</h2>
        <span className="font-mono text-[10.5px] text-slate">ranked · dial the top one first</span>
      </div>
      <ol className="mt-1 flex flex-col divide-y divide-hairline">
        {shown.map((c, i) => (
          <Row key={c.id} c={c} n={i + 1} mx={c.type === "email" ? mx[c.value] : undefined} />
        ))}
      </ol>
      {contacts.length > SHOW && (
        <button type="button" onClick={() => setAll((x) => !x)} className="mt-1 font-mono text-[11px] text-slate underline underline-offset-4 hover:text-ink" aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${contacts.length}`}
        </button>
      )}
    </section>
  );
}
