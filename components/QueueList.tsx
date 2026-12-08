"use client";

import { useMemo } from "react";
import type { ProspectRecord, Status } from "@/lib/client/types";
import { setActive, useStore } from "@/lib/client/store";
import { formatUkDate } from "@/lib/text";
import { cx } from "./ui";

export const STATUS_TONE: Record<Status, string> = {
  Queued: "text-slate border-hairline",
  Researching: "text-accent-text border-accent/40",
  Ready: "text-accent-text border-accent/40 bg-accent-soft",
  Failed: "text-danger border-danger-line bg-danger-soft",
  Called: "text-ink border-hairline-strong",
  Booked: "text-accent-ink bg-accent border-accent",
  Skip: "text-slate border-hairline line-through decoration-1",
};

export function StatusTag({ status }: { status: Status }) {
  return (
    <span className={cx("inline-flex h-[18px] shrink-0 items-center rounded-xs border px-1.5 font-mono text-[10px] uppercase tracking-wide", STATUS_TONE[status])}>
      {status === "Researching" && <span className="mr-1 h-1 w-1 rounded-full bg-accent fw-pulse" aria-hidden />}
      {status}
    </span>
  );
}

function QueueRow({ r, n, activeId }: { r: ProspectRecord; n?: number; activeId: string | null }) {
  return (
    <li>
      <button
        onClick={() => setActive(r.id)}
        aria-current={r.id === activeId ? "true" : undefined}
        className={cx(
          "group flex w-full items-center gap-3 border-l-2 px-4 py-2.5 text-left transition-colors min-[900px]:px-5",
          r.id === activeId ? "border-accent bg-sheet" : "border-transparent hover:bg-sheet",
        )}
      >
        {n !== undefined && <span className="w-4 shrink-0 font-mono text-[10.5px] text-slate tabular">{String(n).padStart(2, "0")}</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-ink">{r.input.fullName}</span>
          <span className="block truncate text-[11.5px] text-slate">
            {r.input.roleCompany || r.input.university || "—"}
            {r.mode === "telethon" && r.input.gradYear ? ` · ${r.input.gradYear}` : ""}
          </span>
        </span>
        <span className="flex flex-col items-end gap-1">
          <StatusTag status={r.status} />
          {r.dossier && <span className="font-mono text-[10px] text-slate">{r.dossier.identityConfidence.toLowerCase()} conf.</span>}
        </span>
      </button>
    </li>
  );
}

export function QueueList() {
  const mode = useStore((s) => s.mode);
  const records = useStore((s) => s.records);
  const queueIds = useStore((s) => s.queue.ids);
  const activeId = useStore((s) => s.activeId);

  const list = useMemo(() => {
    const inQueue = queueIds.map((id) => records.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => Boolean(r) && r!.mode === mode);
    const rest = records.filter((r) => r.mode === mode && !queueIds.includes(r.id)).slice(0, 25);
    return { inQueue, rest };
  }, [records, queueIds, mode]);

  if (!list.inQueue.length && !list.rest.length) {
    return (
      <div className="border-t border-hairline px-5 py-6 text-[12.5px] text-slate">
        <div className="label-caps mb-2">Prospects</div>
        Nothing here yet. Build a dossier or paste a Power Hour list.
      </div>
    );
  }

  return (
    <div className="border-t border-hairline pb-6">
      {list.inQueue.length > 0 && (
        <>
          <div className="label-caps flex items-center justify-between px-4 pb-1.5 pt-4 min-[900px]:px-5">
            <span>Power Hour queue</span>
            <span className="font-mono normal-case tracking-normal">→ next</span>
          </div>
          <ol>
            {list.inQueue.map((r, i) => (
              <QueueRow key={r.id} r={r} n={i + 1} activeId={activeId} />
            ))}
          </ol>
        </>
      )}
      {list.rest.length > 0 && (
        <>
          <div className="label-caps flex items-center justify-between px-4 pb-1.5 pt-4 min-[900px]:px-5">
            <span>Recent</span>
            <span className="font-mono normal-case tracking-normal">{formatUkDate(list.rest[0]!.createdAt)}</span>
          </div>
          <ul>
            {list.rest.map((r) => (
              <QueueRow key={r.id} r={r} activeId={activeId} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
