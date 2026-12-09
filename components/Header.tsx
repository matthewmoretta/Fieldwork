"use client";

import { MODES, type Mode } from "@/lib/schema";
import { getState, isDemo, isPublicVisitor, lock, setMode, updateSettings, useStore } from "@/lib/client/store";
import { signOut } from "@/lib/client/api";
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
  const publicSite = useStore((s) => s.publicAccess);
  const visitor = useStore((s) => isPublicVisitor(s));

  const toggleTheme = () => {
    const current = theme ?? (document.documentElement.getAttribute("data-theme") as "light" | "dark" | null) ?? "dark";
    updateSettings({ theme: current === "dark" ? "light" : "dark" });
  };

  return (
    <header className="top-0 z-30 min-[900px]:sticky border-b border-hairline bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85">
      <div className="mx-auto flex min-h-14 w-full max-w-[1520px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 sm:py-0 min-[900px]:px-6">
        <span className="font-display text-[17px] font-bold leading-none text-ink">Fieldwork</span>

        <div role="group" aria-label="Mode" className="flex rounded-xs border border-hairline bg-sheet p-0.5 sm:ml-2">
          {MODES.map((m) => {
            const active = m === mode;
            return (
              <button
                key={m}
                aria-pressed={active}
                onClick={() => setMode(m)}
                disabled={running && !active}
                title={running && !active ? "Finish or pause the Power Hour first" : MODE_LABEL[m].sub}
                className={cx(
                  "flex h-7 items-center gap-2 whitespace-nowrap rounded-xs px-3 text-[12.5px] font-medium transition-colors disabled:opacity-40",
                  active ? "bg-accent text-accent-ink" : "text-slate hover:text-ink",
                )}
              >
                {MODE_LABEL[m].title}
              </button>
            );
          })}
        </div>

        {demo && (
          <button onClick={() => onOpen("settings")} className="rounded-xs" title="Demo Mode: sample dossiers, no API calls. Change in Settings.">
            <Badge tone="warn">Demo</Badge>
          </button>
        )}

        <nav aria-label="Workspace" className="-mx-2 flex w-full items-center gap-0.5 overflow-x-auto sm:mx-0 sm:ml-auto sm:w-auto">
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
          {visitor ? (
            <Button variant="ghost" size="sm" onClick={() => onOpen("signin")}>
              Owner sign-in
            </Button>
          ) : publicSite ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (getState().queue.state === "running" && !window.confirm("A Power Hour is running. Sign out anyway? It will pause.")) return;
                void signOut();
              }}
            >
              Sign out
            </Button>
          ) : (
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
          )}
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
