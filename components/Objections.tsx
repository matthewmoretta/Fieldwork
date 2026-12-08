"use client";

import { useEffect, useRef, useState } from "react";
import type { Dossier } from "@/lib/schema";
import { CopyButton, Kbd, cx } from "./ui";

/**
 * The live objection drawer. Pivots arrive with the main research call, so
 * opening one is instant mid-call. Keys 1–4 toggle the pills from anywhere.
 */
export function Objections({ d }: { d: Dossier }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const objections = d.objections.slice(0, 4);
  const [lastName, setLastName] = useState(d.name);
  if (d.name !== lastName) {
    setLastName(d.name);
    setOpen(null);
  }

  useEffect(() => {
    const onKey = (e: Event) => {
      const i = (e as CustomEvent<number>).detail;
      if (i >= objections.length) return;
      setOpen((cur) => (cur === i ? null : i));
      ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    window.addEventListener("fw:objection", onKey);
    return () => window.removeEventListener("fw:objection", onKey);
  }, [objections.length]);

  const current = open !== null ? objections[open] : null;

  return (
    <div ref={ref} className="rounded-md border border-ink/80 bg-sheet dark:border-hairline-strong">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline px-6 py-3">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[11px] text-slate">B</span>
          <h2 className="font-serif text-[24px] italic leading-none text-ink">During the call</h2>
          <span className="font-mono text-[11px] text-slate">live objection drawer</span>
        </div>
        <span className="flex items-center gap-1 font-mono text-[10.5px] text-slate">
          press <Kbd>1</Kbd>–<Kbd>4</Kbd>
        </span>
      </div>
      <div className="px-6 py-4">
        <div role="group" aria-label="Objections" className="flex flex-wrap gap-2">
          {objections.map((o, i) => (
            <button
              key={o.label}
              aria-expanded={open === i}
              aria-controls="fw-pivot"
              onClick={() => setOpen(open === i ? null : i)}
              className={cx(
                "flex h-9 items-center gap-2 rounded-sm border px-3 text-[13px] font-medium transition-colors",
                open === i ? "border-accent bg-accent text-accent-ink" : "border-hairline-strong bg-sheet text-ink hover:border-ink/40",
              )}
            >
              <span className={cx("font-mono text-[11px]", open === i ? "opacity-80" : "text-slate")}>{i + 1}</span>“{o.label}”
            </button>
          ))}
        </div>
        <div id="fw-pivot" aria-live="polite" className="mt-3">
          {current ? (
            <div className="fw-in flex items-start gap-4 rounded-sm border-l-2 border-accent bg-accent-soft/60 px-4 py-3.5">
              <p className="flex-1 font-serif text-[18px] leading-[1.5] text-ink">{current.pivot}</p>
              <CopyButton text={current.pivot} />
            </div>
          ) : (
            <p className="text-[12.5px] text-slate">Tap an objection when you hear it. The pivot appears here.</p>
          )}
        </div>
        {d.mode === "telethon" && (
          <p className="mt-3 flex items-start gap-2 border-t border-hairline pt-3 text-[12px] leading-relaxed text-slate">
            <span className="font-semibold text-ink">Respect the no.</span>
            If someone says no clearly, or mentions hardship, thank them warmly and close. Don’t push or re-ask (Fundraising Regulator, Code of Fundraising Practice).
          </p>
        )}
      </div>
    </div>
  );
}
