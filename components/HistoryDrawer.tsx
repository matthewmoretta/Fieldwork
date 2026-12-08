"use client";

import { useMemo, useState } from "react";
import { CONFIDENCE, type Mode } from "@/lib/schema";
import { STATUSES, type Status } from "@/lib/client/types";
import { clearEverything, deleteRecord, setActive, setMode, useStore } from "@/lib/client/store";
import { recordsToCsv, recordsToMarkdown } from "@/lib/export";
import { formatUkDate, formatUkDateTime } from "@/lib/text";
import { Button, Dialog, Drawer, cx, inputClass } from "./ui";
import { StatusTag } from "./QueueList";

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const selectClass = "h-8 rounded-sm border border-hairline-strong bg-sheet px-2 text-[12.5px] text-ink";

export function HistoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const records = useStore((s) => s.records);
  const [q, setQ] = useState("");
  const [mode, setModeFilter] = useState<"all" | Mode>("all");
  const [status, setStatusFilter] = useState<"all" | Status>("all");
  const [conf, setConf] = useState<"all" | (typeof CONFIDENCE)[number]>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [alsoSettings, setAlsoSettings] = useState(false);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const fromT = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
    const toT = to ? new Date(`${to}T23:59:59`).getTime() : Infinity;
    return records.filter((r) => {
      if (mode !== "all" && r.mode !== mode) return false;
      if (status !== "all" && r.status !== status) return false;
      if (conf !== "all" && r.dossier?.identityConfidence !== conf) return false;
      const t = new Date(r.createdAt).getTime();
      if (t < fromT || t > toT) return false;
      if (needle) {
        const hay = [r.input.fullName, r.input.roleCompany, r.input.university, r.dossier?.company, r.dossier?.snapshot, ...r.calls.map((c) => c.notes)].join(" ").toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [records, q, mode, status, conf, from, to]);

  const stamp = formatUkDate(new Date()).split("/").reverse().join("-");

  return (
    <Drawer open={open} onClose={onClose} title="History" kicker="All dossiers & call logs" width={760}>
      <div className="sticky top-0 z-10 flex flex-col gap-2 border-b border-hairline bg-paper px-6 py-4">
        <div className="flex gap-2">
          <label htmlFor="fw-hist-q" className="sr-only">
            Search
          </label>
          <input id="fw-hist-q" data-autofocus className={cx(inputClass, "h-8")} placeholder="Search names, companies, notes…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Mode" className={selectClass} value={mode} onChange={(e) => setModeFilter(e.target.value as typeof mode)}>
            <option value="all">All modes</option>
            <option value="telethon">Telethon</option>
            <option value="sdr">SDR</option>
          </select>
          <select aria-label="Status" className={selectClass} value={status} onChange={(e) => setStatusFilter(e.target.value as typeof status)}>
            <option value="all">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select aria-label="Identity confidence" className={selectClass} value={conf} onChange={(e) => setConf(e.target.value as typeof conf)}>
            <option value="all">Any confidence</option>
            {CONFIDENCE.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-[12px] text-slate">
            From
            <input type="date" className={cx(selectClass, "font-mono text-[11.5px]")} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="flex items-center gap-1 text-[12px] text-slate">
            To
            <input type="date" className={cx(selectClass, "font-mono text-[11.5px]")} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-slate">
            {filtered.length} of {records.length}
          </span>
          <div className="flex gap-1.5">
            <Button size="sm" disabled={!filtered.length} onClick={() => download(`fieldwork-${stamp}.md`, recordsToMarkdown(filtered), "text/markdown;charset=utf-8")}>
              Export Markdown
            </Button>
            <Button size="sm" disabled={!filtered.length} onClick={() => download(`fieldwork-${stamp}.csv`, recordsToCsv(filtered), "text/csv;charset=utf-8")}>
              Export CSV
            </Button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="px-6 py-10 text-center text-[13px] text-slate">{records.length ? "Nothing matches those filters." : "No dossiers yet."}</p>
      ) : (
        <ul className="divide-y divide-hairline">
          {filtered.map((r) => (
            <li key={r.id} className="flex items-center gap-4 px-6 py-3 hover:bg-sheet">
              <button
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  setMode(r.mode);
                  setActive(r.id);
                  onClose();
                }}
              >
                <span className="flex items-center gap-2">
                  <span className="truncate font-serif text-[17px] text-ink">{r.input.fullName}</span>
                  <span className="font-mono text-[10px] uppercase text-slate">{r.mode === "telethon" ? "Telethon" : "SDR"}</span>
                </span>
                <span className="block truncate text-[12px] text-slate">
                  {[r.input.roleCompany, r.dossier ? `${r.dossier.identityConfidence} confidence` : null, r.calls.length ? `${r.calls.length} call${r.calls.length > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}
                </span>
              </button>
              <span className="hidden font-mono text-[10.5px] text-slate sm:block">{formatUkDateTime(r.createdAt)}</span>
              <StatusTag status={r.status} />
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Delete ${r.input.fullName}`}
                onClick={() => {
                  if (window.confirm(`Delete ${r.input.fullName}'s dossier and call log?`)) deleteRecord(r.id);
                }}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-6 py-5">
        <p className="max-w-[46ch] text-[12px] leading-relaxed text-slate">Your data lives only in this browser (localStorage). Nothing is stored on the server. Clearing your browser data deletes it.</p>
        <Button variant="danger" size="sm" onClick={() => setConfirmClear(true)} disabled={!records.length}>
          Clear all data…
        </Button>
      </div>

      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear all data?"
        description="This permanently deletes every dossier, queue and call log in this browser. It can't be undone."
        width={440}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClear(false)} data-autofocus>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                clearEverything(alsoSettings);
                setConfirmClear(false);
              }}
            >
              Delete everything
            </Button>
          </>
        }
      >
        <label className="flex items-center gap-2 text-[13px] text-ink">
          <input type="checkbox" checked={alsoSettings} onChange={(e) => setAlsoSettings(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
          Also remove my saved API key and settings
        </label>
      </Dialog>
    </Drawer>
  );
}
