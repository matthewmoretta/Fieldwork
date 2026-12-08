"use client";

import { useState, type FormEvent } from "react";
import { checkStatus } from "@/lib/client/api";
import { unlock } from "@/lib/client/store";
import { Button, inputClass } from "./ui";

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
      <form onSubmit={onSubmit} className="w-full max-w-[380px] rounded-md border border-hairline bg-sheet p-8">
        <div className="label-caps mb-6 flex items-center justify-between">
          <span>Fieldwork</span>
          <span className="font-mono normal-case tracking-normal">No. 001</span>
        </div>
        <h1 className="font-serif text-[34px] leading-[1.05] text-ink">
          Call dossiers,
          <br />
          <span className="italic text-slate">before you dial.</span>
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
          className={`${inputClass} mt-1 font-mono`}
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
