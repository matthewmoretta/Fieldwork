"use client";

import { useState, type FormEvent } from "react";
import { checkStatus } from "@/lib/client/api";
import { unlock } from "@/lib/client/store";
import { Button, Dialog, inputClass } from "./ui";

/**
 * The lock screen is a convenience only: every API route checks the passcode
 * on the server, which is the real protection.
 */
export function LockScreen() {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!code) return;
    setBusy(true);
    setError(null);
    const r = await checkStatus(code);
    setBusy(false);
    if (r.ok) unlock(code, r.value);
    else setError(r.error.code === "unauthorised" ? "That passcode isn't right." : r.error.message);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4">
      <form onSubmit={onSubmit} className="w-full max-w-[380px] rounded-md border border-hairline bg-sheet p-8 shadow-[var(--shadow)]">
        <div className="mb-8 font-display text-[15px] font-bold text-ink">Fieldwork</div>
        <h1 className="font-display text-[30px] font-semibold leading-[1.1] text-ink">
          Call dossiers,
          <br />
          <span className="text-slate">before you dial.</span>
        </h1>
        <p className="mt-3 text-[13.5px] leading-relaxed text-slate">Enter the passcode to open the workspace.</p>
        <label htmlFor="fw-passcode" className="mt-6 block text-[12px] font-medium text-ink">
          Passcode
        </label>
        <input
          id="fw-passcode"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className={`${inputClass} mt-1`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "fw-passcode-err" : undefined}
        />
        {error && (
          <p id="fw-passcode-err" role="alert" className="mt-2 text-[12.5px] text-danger">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" className="mt-5 w-full" disabled={busy || !code}>
          {busy ? "Checking…" : "Unlock"}
        </Button>
        <p className="mt-6 border-t border-hairline pt-4 text-[11.5px] leading-relaxed text-slate">
          Prospect data is stored only in this browser. Don&apos;t use Fieldwork on a shared computer.
        </p>
      </form>
    </div>
  );
}

/** Owner sign-in on a public site: the same passcode, in a small dialog over the workspace. */
export function OwnerSignIn({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!code) return;
    setBusy(true);
    setError(null);
    const r = await checkStatus(code);
    setBusy(false);
    if (r.ok && r.value.access !== "public") {
      unlock(code, r.value);
      setCode("");
      onClose();
    } else setError(!r.ok && r.error.code !== "unauthorised" ? r.error.message : "That passcode isn't right.");
  }

  return (
    <Dialog open={open} onClose={onClose} title="Owner sign-in" width={400}>
      <form onSubmit={onSubmit}>
        <label htmlFor="fw-owner-passcode" className="block text-[12px] font-medium text-ink">
          Passcode
        </label>
        <input
          id="fw-owner-passcode"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className={`${inputClass} mt-1`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "fw-owner-err" : undefined}
        />
        {error && (
          <p id="fw-owner-err" role="alert" className="mt-2 text-[12.5px] text-danger">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" className="mt-5 w-full" disabled={busy || !code}>
          {busy ? "Checking…" : "Sign in"}
        </Button>
      </form>
    </Dialog>
  );
}
