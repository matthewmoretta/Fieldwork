"use client";

import { Dialog, Kbd, ModKey } from "./ui";

export function ShortcutsOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rows: [React.ReactNode, string][] = [
    [
      <>
        <Kbd>
          <ModKey />
        </Kbd>
        <Kbd>K</Kbd>
      </>,
      "Focus the name field",
    ],
    [
      <>
        <Kbd>
          <ModKey />
        </Kbd>
        <Kbd>↵</Kbd>
      </>,
      "Submit (build dossier, run queue, format notes)",
    ],
    [<Kbd key="r">→</Kbd>, "Next prospect"],
    [
      <>
        <Kbd>1</Kbd>
        <span className="text-slate">–</span>
        <Kbd>4</Kbd>
      </>,
      "Toggle objection pills",
    ],
    [<Kbd key="q">?</Kbd>, "Show this list"],
    [<Kbd key="e">Esc</Kbd>, "Close a panel"],
  ];
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" width={440} description="Single-key shortcuts work when you're not typing in a field.">
      <dl className="divide-y divide-hairline">
        {rows.map(([keys, label], i) => (
          <div key={i} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[13.5px] text-ink">{label}</dt>
            <dd className="flex items-center gap-1">{keys}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
