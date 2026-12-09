"use client";

import { useCallback, useEffect, useState } from "react";
import { checkStatus, enterAsVisitor, fetchConfig } from "@/lib/client/api";
import { captureFromHash } from "@/lib/collector";
import { getState, hydrate, nextProspectId, setActive, setState, unlock, useStore } from "@/lib/client/store";
import { startRun } from "@/lib/client/runner";
import { LockScreen, OwnerSignIn } from "./LockScreen";
import { Header } from "./Header";
import { LeftPanel } from "./LeftPanel";
import { DossierPanel } from "./DossierPanel";
import { SettingsModal } from "./SettingsModal";
import { HistoryDrawer } from "./HistoryDrawer";
import { AboutDrawer } from "./AboutDrawer";
import { ShortcutsOverlay } from "./ShortcutsOverlay";

export type Overlay = null | "settings" | "history" | "about" | "shortcuts" | "signin";

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export function App() {
  const hydrated = useStore((s) => s.hydrated);
  const unlocked = useStore((s) => s.unlocked);
  const passcodeNotice = useStore((s) => s.passcodeNotice);
  const theme = useStore((s) => s.settings.theme);
  const storageFull = useStore((s) => s.storageFull);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [checking, setChecking] = useState(true);

  // Load saved data, check the production-passcode warning, and re-use this tab's passcode if there is one.
  useEffect(() => {
    // A "Send to Fieldwork" hand-off: lift it out of the URL before anything else.
    captureFromHash();
    hydrate();
    const saved = getState().passcode;
    void (async () => {
      const c = await fetchConfig();
      setState({
        publicAccess: c.publicAccess,
        // A public site still works without APP_PASSCODE (no owner sign-in), so only warn when it's locked.
        passcodeNotice: c.passcodeMissingInProduction && !c.publicAccess ? "missing-prod" : c.passcodeOffInDevelopment ? "off-dev" : null,
      });
      // This tab's owner passcode first; otherwise, on a public site, straight in as a visitor.
      const r = saved ? await checkStatus(saved) : null;
      if (r?.ok) unlock(saved, r.value);
      else if (c.publicAccess) await enterAsVisitor();
      setChecking(false);
    })();
  }, []);

  // Apply the saved theme; dark until one is chosen.
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.setAttribute("data-theme", theme ?? "dark");
  }, [theme, hydrated]);

  // Resume an interrupted Power Hour once the app is unlocked.
  useEffect(() => {
    if (unlocked && getState().resumedRun && getState().queue.state !== "idle") void startRun();
  }, [unlocked]);

  const onKey = useCallback(
    (e: KeyboardEvent) => {
      if (!getState().unlocked) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOverlay(null);
        window.dispatchEvent(new CustomEvent("fw:focus-name"));
        return;
      }
      if (overlay || mod || e.altKey) return;
      if (isTyping(e.target)) return;
      if (e.key === "?") {
        e.preventDefault();
        setOverlay("shortcuts");
      } else if (e.key === "ArrowRight") {
        const id = nextProspectId();
        if (id) {
          e.preventDefault();
          setActive(id);
        }
      } else if (/^[1-4]$/.test(e.key)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("fw:objection", { detail: Number(e.key) - 1 }));
      }
    },
    [overlay],
  );

  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  if (!hydrated || checking) {
    return <div className="min-h-screen bg-paper" aria-busy="true" />;
  }

  return (
    <>
      {passcodeNotice === "missing-prod" && (
        <div role="alert" className="border-b border-danger-line bg-danger-soft px-4 py-2 text-center text-[13px] font-medium text-danger">
          No passcode set, so Fieldwork is locked. Set APP_PASSCODE in Vercel (Settings → Environment Variables), then redeploy.
        </div>
      )}
      {passcodeNotice === "off-dev" && (
        <div role="status" className="border-b border-warn-line bg-warn-soft px-4 py-1.5 text-center text-[12.5px] text-warn">
          Development: APP_PASSCODE isn&apos;t set, so any passcode unlocks. Set one in .env.local before sharing this.
        </div>
      )}
      {storageFull && (
        <div role="alert" className="border-b border-warn-line bg-warn-soft px-4 py-2 text-center text-[13px] text-warn">
          This browser&apos;s storage is full, so new changes aren&apos;t being saved. Export from History, then delete old dossiers.
        </div>
      )}
      {!unlocked ? (
        <LockScreen />
      ) : (
        <div className="flex min-h-screen flex-col">
          <Header onOpen={setOverlay} />
          <main className="mx-auto grid w-full max-w-[1520px] flex-1 grid-cols-1 min-[900px]:grid-cols-[minmax(340px,400px)_1fr]">
            <LeftPanel />
            <DossierPanel />
          </main>
          <SettingsModal open={overlay === "settings"} onClose={() => setOverlay(null)} />
          <HistoryDrawer open={overlay === "history"} onClose={() => setOverlay(null)} />
          <AboutDrawer open={overlay === "about"} onClose={() => setOverlay(null)} />
          <ShortcutsOverlay open={overlay === "shortcuts"} onClose={() => setOverlay(null)} />
          <OwnerSignIn open={overlay === "signin"} onClose={() => setOverlay(null)} />
        </div>
      )}
    </>
  );
}
