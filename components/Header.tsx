"use client";

import { MODES, type Mode } from "@/lib/schema";
import { getState, isDemo, lock, setMode, updateSettings, useStore } from "@/lib/client/store";
import type { Overlay } from "./App";
import { Badge, Button, Kbd, cx } from "./ui";

export const MODE_LABEL: Record<Mode, { title: string; sub: string }> = {
  telethon: { title: "Uni Telethon", sub: "Alumni fundraising" },
  sdr: { title: "B2B SDR", sub: "Outbound sales" },
};

export function Header({ onOpen }: { onOpen: (o: Overlay) => void }) {
  const mode = useStore((s) => s.mode);
  const demo = useStore((s) => isDemo(s));
  const theme = useStore((s) => s.settings.theme);
  const running = useStore((s) => s.queue.state === "running");

  const toggleTheme = () => {
    const current = theme ?? (document.documentElement.getAttribute("data-theme") as "light" | "dark" | null) ?? "light";
    updateSettings({ theme: current === "dark" ? "light" : "dark" });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85">
      <div className="mx-auto flex h-14 w-full max-w-[1520px] items-center gap-4 px-4 min-[900px]:px-6">
        <div className="flex items-baseline gap-2">
          <span className="font-serif text-[22px] font-medium leading-none tracking-[-0.01em] text-ink">Fieldwork</span>
          <span className="hidden font-mono text-[10.5px] text-slate sm:inline">call dossiers</span>
        </div>

        <div role="radiogroup" aria-label="Mode" className="ml-2 flex rounded-sm border border-hairline-strong bg-sheet p-0.5">
          {MODES.map((m) => {
            const active = m === mode;
            return (
              <button
                key={m}
                role="radio"
                aria-checked={active}
                onClick={() => setMode(m)}
                disabled={running && !active}
                title={running && !active ? "Finish or pause the Power Hour first" : MODE_LABEL[m].sub}
                className={cx(
                  "flex h-7 items-center gap-2 rounded-xs px-2.5 text-[12.5px] font-medium transition-colors disabled:opacity-40",
                  active ? "bg-accent text-accent-ink" : "text-slate hover:text-ink",
                )}
              >
                {MODE_LABEL[m].title}
                <span className={cx("hidden font-mono text-[10px] font-normal lg:inline", active ? "opacity-80" : "opacity-70")}>{MODE_LABEL[m].sub}</span>
              </button>
            );
          })}
        </div>

        {demo && (
          <button onClick={() => onOpen("settings")} className="rounded-xs" title="Demo Mode: sample dossiers, no API calls. Change in Settings.">
            <Badge tone="warn">Demo</Badge>
          </button>
        )}

        <nav aria-label="Workspace" className="ml-auto flex items-center gap-0.5">
          <Button variant="ghost" size="sm" onClick={() => onOpen("history")}>
            History
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onOpen("about")}>
            About
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onOpen("settings")}>
            Settings
          </Button>
          <span className="mx-1 h-4 w-px bg-hairline" aria-hidden />
          <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label="Switch between light and dark theme" title="Paper / ink theme">
            <ThemeGlyph />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onOpen("shortcuts")} aria-label="Keyboard shortcuts" title="Keyboard shortcuts">
            <Kbd>?</Kbd>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (getState().queue.state === "running" && !window.confirm("A Power Hour is running. Lock anyway? It will resume when you unlock.")) return;
              lock();
            }}
            title="Lock Fieldwork"
          >
            Lock
          </Button>
        </nav>
      </div>
    </header>
  );
}

function ThemeGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor" />
    </svg>
  );
}
