"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import { MAX_BATCH, parseBatch, rowToRoleCompany, type BatchRow } from "@/lib/csv";
import { ProspectInputSchema } from "@/lib/schema";
import { addRecords, aiPreflight, createRecord, getState, setState, updateRecord, useStore } from "@/lib/client/store";
import { cancelRun, pauseRun, startRun } from "@/lib/client/runner";
import { Button, Kbd, ModKey, cx, inputClass, textareaClass } from "./ui";

const SAMPLE_TELETHON = `Name, Grad Year, Role, Phone, Email
Isla Brennan, 2023, Graduate Sustainability Analyst, 07700 900461, isla.brennan@mail.example
Marcus Penhallow, 2004, "Finance Director, Corve & Tamar Foods", 01632 960718, m.penhallow@mail.example`;

const SAMPLE_SDR = `Priya Natarajan-Hale\tHalden Analytics\tVP Engineering\t020 7946 0321\tpriya@halden-analytics.example
Tom Achterberg\tQuillstone Ltd\tHead of Platform\t020 7946 0988\ttom@quillstone.example`;

export function PowerHour() {
  const mode = useStore((s) => s.mode);
  const queue = useStore((s) => s.queue);
  const records = useStore((s) => s.records);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<BatchRow[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [batchUni, setBatchUni] = useState("");

  const queued = useMemo(() => queue.ids.map((id) => records.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => Boolean(r)), [queue.ids, records]);
  const done = queued.filter((r) => !["Queued", "Researching"].includes(r.status)).length;
  const current = queued.find((r) => r.status === "Researching");
  const failed = queued.filter((r) => r.status === "Failed").length;
  const remaining = queued.filter((r) => r.status === "Queued").length;
  const total = queued.length;

  function parse() {
    const result = parseBatch(text);
    const bits: string[] = [];
    bits.push(`${result.rows.length} prospect${result.rows.length === 1 ? "" : "s"} found${result.hadHeader ? " (header row detected)" : ""}.`);
    if (result.skipped) bits.push(`${result.skipped} row${result.skipped === 1 ? "" : "s"} skipped (no name).`);
    if (result.truncated) bits.push(`${result.truncated} over the ${MAX_BATCH}-prospect limit left out.`);
    setNotice(bits.join(" "));
    setRows(result.rows);
  }

  const needsAnchor = (r: BatchRow) => !(r.company.trim() || r.role.trim() || r.gradYear.trim() || (mode === "telethon" && batchUni.trim()));
  const bare = rows ? rows.filter(needsAnchor).length : 0;

  function editRow(i: number, k: keyof BatchRow, v: string) {
    setRows((rs) => rs && rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  }

  function addAndRun() {
    if (!rows?.length || bare > 0) return;
    const missingKey = aiPreflight();
    if (missingKey) {
      setNotice(missingKey);
      return;
    }
    const s = getState();
    const ctx = { callerName: s.settings.callerName, offering: s.settings.offering[mode] };
    const created = rows
      .map((r) => {
        const parsed = ProspectInputSchema.safeParse({
          mode,
          fullName: r.fullName,
          roleCompany: rowToRoleCompany(r, mode),
          gradYear: r.gradYear,
          university: mode === "telethon" ? batchUni : "",
          phone: r.phone,
          email: r.email,
        });
        return parsed.success ? createRecord(parsed.data, ctx, "batch") : null;
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (!created.length) return;
    addRecords(created);
    setState((st) => {
      const stillQueued = st.queue.ids.filter((id) => st.records.find((r) => r.id === id)?.status === "Queued");
      return { queue: { ids: [...stillQueued, ...created.map((c) => c.id)], state: st.queue.state } };
    });
    setRows(null);
    setText("");
    setNotice(null);
    void startRun();
  }

  function onKeyDown(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (rows?.length) addAndRun();
      else if (text.trim()) parse();
    }
  }

  const statusLine =
    queue.state === "running" && current
      ? `Researching ${done + 1} of ${total}: ${current.input.fullName}${current.attempts > 1 ? " (retrying)" : ""}`
      : queue.state === "paused"
        ? `Paused: ${done} of ${total} done, ${remaining} waiting.`
        : total
          ? `${done} of ${total} done${failed ? `, ${failed} failed` : ""}.`
          : "";

  return (
    <div className="flex flex-col gap-3.5 px-4 py-5 min-[900px]:px-5" onKeyDown={onKeyDown}>
      <div>
        <h2 className="font-display text-[17px] font-semibold leading-none text-ink">Power Hour</h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate">
          Paste up to {MAX_BATCH} prospects (Name, {mode === "telethon" ? "Grad Year" : "Company"}, Role, Phone, Email). Headers optional; commas or tabs both work, and Salesforce, HubSpot or Raiser&apos;s Edge exports paste straight in.
        </p>
      </div>

      {total > 0 && (
        <section aria-label="Batch progress" className="rounded-sm border border-hairline bg-sheet p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="label-caps">Queue</span>
            <span className="text-[11px] tabular text-slate">
              {done}/{total}
            </span>
          </div>
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-sunk" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Prospects researched">
            <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
          <p aria-live="polite" aria-atomic="true" className="mt-2 min-h-[1.25em] text-[12.5px] text-ink">
            {statusLine}
          </p>
          <div className="mt-2 flex gap-2">
            {queue.state === "running" ? (
              <Button size="sm" onClick={pauseRun}>
                Pause
              </Button>
            ) : remaining > 0 ? (
              <Button size="sm" variant="primary" onClick={() => void startRun()}>
                {queue.state === "paused" ? "Resume" : "Run"} ({remaining})
              </Button>
            ) : null}
            {queue.state !== "idle" && (
              <Button size="sm" variant="ghost" onClick={cancelRun}>
                Cancel
              </Button>
            )}
            {queue.state !== "running" && failed > 0 && (
              <Button
                size="sm"
                onClick={() => {
                  queued.filter((r) => r.status === "Failed").forEach((r) => updateRecord(r.id, { status: "Queued", error: null }));
                  void startRun();
                }}
              >
                Retry failed ({failed})
              </Button>
            )}
            {queue.state === "idle" && remaining === 0 && (
              <Button size="sm" variant="ghost" onClick={() => setState({ queue: { ids: [], state: "idle" } })}>
                Clear queue
              </Button>
            )}
          </div>
        </section>
      )}

      {!rows ? (
        <>
          <label htmlFor="fw-batch" className="sr-only">
            Prospect list
          </label>
          <textarea
            id="fw-batch"
            rows={8}
            className={cx(textareaClass, " text-[12px] leading-[1.6]")}
            placeholder={mode === "telethon" ? SAMPLE_TELETHON : SAMPLE_SDR}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex items-center justify-between gap-2">
            <button type="button" className="text-[11px] font-medium text-slate transition-colors hover:text-ink" onClick={() => setText(mode === "telethon" ? SAMPLE_TELETHON : SAMPLE_SDR)}>
              Use sample
            </button>
            <Button variant="primary" onClick={parse} disabled={!text.trim()}>
              Preview list
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          {notice && (
            <p className="text-[12px] text-slate" role="status">
              {notice}
            </p>
          )}
          {bare > 0 && (
            <p className="rounded-sm border border-warn-line bg-warn-soft px-2.5 py-1.5 text-[12px] text-warn">
              {bare} row{bare === 1 ? " has" : "s have"} only a name. Add a {mode === "telethon" ? "grad year or university" : "company or role"} so Fieldwork never searches a bare name.
            </p>
          )}
          <div className="overflow-x-auto rounded-sm border border-hairline bg-sheet">
            <table className="w-full min-w-[520px] border-collapse text-[12px]">
              <caption className="sr-only">Preview: correct anything before running</caption>
              <thead>
                <tr className="border-b border-hairline text-left">
                  {["Name", mode === "telethon" ? "Grad yr" : "Company", "Role", "Phone", "Email", ""].map((h) => (
                    <th key={h} scope="col" className="label-caps px-2 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b border-hairline last:border-0">
                    {(["fullName", mode === "telethon" ? "gradYear" : "company", "role", "phone", "email"] as const).map((k) => (
                      <td key={k} className="p-1">
                        <input
                          aria-label={`${k} for row ${i + 1}`}
                          aria-invalid={k !== "fullName" && k !== "phone" && k !== "email" && needsAnchor(r) ? true : undefined}
                          className={cx(inputClass, "h-7 px-1.5 text-[12px]", k === "phone" && "font-mono", k !== "fullName" && k !== "phone" && k !== "email" && needsAnchor(r) && "!border-warn")}
                          value={r[k]}
                          onChange={(e) => editRow(i, k, e.target.value)}
                        />
                      </td>
                    ))}
                    <td className="p-1">
                      <button type="button" aria-label={`Remove ${r.fullName}`} className="h-7 w-7 rounded-xs text-slate hover:bg-sunk hover:text-danger" onClick={() => setRows((rs) => rs && rs.filter((_, j) => j !== i))}>
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => setRows(null)}>
              ← Edit paste
            </Button>
            <Button variant="primary" onClick={addAndRun} disabled={!rows.length || bare > 0}>
              Queue &amp; run {rows.length}
              <span aria-hidden className="ml-1 flex items-center gap-0.5 opacity-80">
                <Kbd className="!border-accent-ink/20 !bg-transparent !text-accent-ink/70">
                  <ModKey />
                </Kbd>
                <Kbd className="!border-accent-ink/20 !bg-transparent !text-accent-ink/70">↵</Kbd>
              </span>
            </Button>
          </div>
          {mode === "telethon" && (
            <label className="flex items-center gap-2 text-[12px] text-ink">
              <span className="shrink-0">University for all rows</span>
              <input className={cx(inputClass, "h-7 text-[12px]")} value={batchUni} onChange={(e) => setBatchUni(e.target.value)} placeholder="e.g. University of Ashworth" />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
