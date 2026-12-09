"use client";

import { useEffect, useId, useRef, useState } from "react";
import { COLD_EMAIL_WORD_LIMIT, LINKEDIN_NOTE_CHAR_LIMIT, type Dossier } from "@/lib/schema";
import type { ProspectRecord } from "@/lib/client/types";
import { updateRecord, useStore } from "@/lib/client/store";
import { countChars, countWords, findBannedPhrases, personalise } from "@/lib/text";
import { Badge, Button, CopyButton, SectionHead, cx, textareaClass, inputClass } from "./ui";

type Counter = { kind: "words" | "chars"; limit: number };

function ScriptBlock({
  rec,
  field,
  label,
  original,
  counter,
  hint,
  rows = 4,
  singleLine = false,
}: {
  rec: ProspectRecord;
  field: string;
  label: string;
  original: string;
  counter?: Counter;
  hint?: string;
  rows?: number;
  singleLine?: boolean;
}) {
  const saved = rec.edits[field];
  const [value, setValue] = useState(saved ?? original);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();

  // When a different prospect (or a re-run) comes in, reset to its text.
  const key = `${rec.id}:${original}`;
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setValue(saved ?? original);
  }

  // Debounced save. On unmount (switching prospect, Save & next) any pending edit is saved, not dropped.
  const pending = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      pending.current?.();
    },
    [],
  );

  const commit = (v: string) => {
    if (timer.current) clearTimeout(timer.current);
    const id = rec.id;
    const save = () => {
      pending.current = null;
      updateRecord(id, (r) => {
        const edits = { ...r.edits };
        if (v === original) delete edits[field];
        else edits[field] = v;
        return { edits };
      });
    };
    pending.current = save;
    timer.current = setTimeout(save, 400);
  };

  const count = counter ? (counter.kind === "words" ? countWords(value) : countChars(value)) : 0;
  const over = counter ? count > counter.limit : false;
  const banned = findBannedPhrases(value);
  const edited = value !== original;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
          {label}
          {edited && <span className="font-mono text-[10px] font-normal uppercase tracking-wide text-slate">edited</span>}
        </label>
        <div className="flex items-center gap-1.5">
          {counter && (
            <Badge tone={over ? "danger" : "neutral"} className="tabular" aria-live="polite">
              {count}/{counter.limit} {counter.kind}
            </Badge>
          )}
          {edited && (
            <Button
              size="sm"
              variant="ghost"
              className="font-mono !text-[11px] uppercase"
              onClick={() => {
                setValue(original);
                commit(original);
              }}
            >
              Reset
            </Button>
          )}
          <CopyButton text={value} label="Copy" what={label.toLowerCase()} />
        </div>
      </div>
      {singleLine ? (
        <input
          id={id}
          className={cx(inputClass, "font-medium", over && "!border-danger")}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            commit(e.target.value);
          }}
        />
      ) : (
        <textarea
          id={id}
          rows={rows}
          className={cx(textareaClass, "autogrow min-h-[84px] text-[14px] leading-[1.6]", over && "!border-danger")}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            commit(e.target.value);
          }}
        />
      )}
      {(hint || banned.length > 0 || over) && (
        <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
          {over && counter && (
            <span className="text-danger">
              Over the {counter.limit}-{counter.kind === "words" ? "word" : "character"} limit{counter.kind === "chars" ? " (free LinkedIn accounts cut off around here)" : ""}.
            </span>
          )}
          {banned.map((b) => (
            <Badge key={b} tone="danger" mono={false}>
              Banned phrase: “{b}”
            </Badge>
          ))}
          {hint && !over && !banned.length && <span className="text-slate">{hint}</span>}
        </div>
      )}
    </div>
  );
}

export function Scripts({ rec, d }: { rec: ProspectRecord; d: Dossier }) {
  const name = useStore((s) => s.settings.callerName);
  const p = (t: string) => personalise(t, name);
  return (
    <div className="rounded-md border border-hairline bg-sheet p-6">
      <SectionHead index="06" title="Ready-to-fire scripts" aside={<span className="font-mono text-[10.5px] text-slate">edit in place, then copy</span>} />
      {d.mode === "telethon" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <ScriptBlock rec={rec} field="opener" label="30-second call opener" original={p(d.scripts.opener)} rows={4} />
          </div>
          {d.scripts.rapportQuestions.slice(0, 2).map((q, i) => (
            <ScriptBlock key={i} rec={rec} field={`rapport${i}`} label={`Rapport question ${i + 1}`} original={p(q)} rows={2} />
          ))}
          <div className="lg:col-span-2">
            <ScriptBlock
              rec={rec}
              field="transitionToAsk"
              label="Transition to the ask"
              original={p(d.scripts.transitionToAsk)}
              rows={3}
              hint={`Then pause and let them answer. Your suggested ask (don't read out): ${d.landmines.askSuggestion.replace(/\s*Suggestion for the caller only, not to be read out\.?/i, "")}`}
            />
          </div>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="flex flex-col gap-3 lg:col-span-2">
            <ScriptBlock rec={rec} field="coldEmailSubject" label="Cold email · subject" original={p(d.scripts.coldEmailSubject)} singleLine />
            <ScriptBlock
              rec={rec}
              field="coldEmail"
              label="Cold email · body"
              original={p(d.scripts.coldEmail)}
              counter={{ kind: "words", limit: COLD_EMAIL_WORD_LIMIT }}
              rows={7}
              hint={d.meta.emailRegenerated ? "Regenerated once to get it under the limit." : "Counted in code, not by the model."}
            />
          </div>
          <ScriptBlock rec={rec} field="callOpener" label="20-second permission-based opener" original={p(d.scripts.callOpener)} rows={5} />
          <ScriptBlock rec={rec} field="linkedinNote" label="LinkedIn connection note" original={p(d.scripts.linkedinNote)} counter={{ kind: "chars", limit: LINKEDIN_NOTE_CHAR_LIMIT }} rows={4} />
        </div>
      )}
    </div>
  );
}
