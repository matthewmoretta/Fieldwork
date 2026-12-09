"use client";

import { useState } from "react";
import { testKey } from "@/lib/client/api";
import { isDemo, updateSettings, useStore } from "@/lib/client/store";
import { Button, Dialog, Field, cx, inputClass } from "./ui";

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const server = useStore((s) => s.serverStatus);
  const demo = useStore((s) => isDemo(s));
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  async function runTest() {
    setTesting(true);
    setTest(null);
    const r = await testKey();
    setTesting(false);
    setTest(r.ok ? { ok: true, text: r.value.message } : { ok: false, text: r.error.message });
  }

  const demoChoice = settings.demo === null ? "auto" : settings.demo ? "on" : "off";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Settings"
      description="Saved in this browser only. Changes apply straight away."
      width={560}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-3">
          <div className="label-caps">Anthropic</div>
          <Field label="API key" htmlFor="fw-key" hint={settings.apiKey ? "saved in this browser" : server?.hasServerKey ? "using server key" : "none"}>
            <div className="flex gap-1.5">
              <input
                id="fw-key"
                data-autofocus
                type={show ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                placeholder={server?.hasServerKey ? "Leave blank to use ANTHROPIC_API_KEY" : "sk-ant-…"}
                className={cx(inputClass, "font-mono text-[12.5px]")}
                value={settings.apiKey}
                onChange={(e) => updateSettings({ apiKey: e.target.value.trim() })}
              />
              <Button size="md" variant="ghost" onClick={() => setShow((s) => !s)} aria-pressed={show}>
                {show ? "Hide" : "Show"}
              </Button>
            </div>
          </Field>
          <Field label="Model" htmlFor="fw-model" hint={`server default: ${server?.serverModel ?? "claude-sonnet-5-5"}`}>
            <input
              id="fw-model"
              autoComplete="off"
              spellCheck={false}
              placeholder="claude-sonnet-5-5"
              className={cx(inputClass, "font-mono text-[12.5px]")}
              value={settings.model}
              onChange={(e) => updateSettings({ model: e.target.value.trim() })}
            />
          </Field>
          <div className="flex items-start gap-3">
            <Button onClick={runTest} disabled={testing || (!settings.apiKey && !server?.hasServerKey)}>
              {testing ? "Testing…" : "Test key"}
            </Button>
            <p role="status" aria-live="polite" className={cx("min-h-[1.5em] pt-2 text-[12.5px] leading-snug", test?.ok ? "text-accent-text" : "text-danger")}>
              {test?.text}
            </p>
          </div>
          <p className="text-[11.5px] leading-relaxed text-slate">
            The key is sent to your own Fieldwork server with each request and passed to Anthropic; it&apos;s never logged. Anyone using this browser profile can see it, so don&apos;t save it on a shared computer.
          </p>
        </section>

        <section className="flex flex-col gap-2 border-t border-hairline pt-4">
          <div className="label-caps">UK Companies House (optional, free)</div>
          <Field label="Companies House API key" htmlFor="fw-ch" hint={settings.companiesHouseKey ? "saved in this browser" : server?.hasServerCompaniesHouseKey ? "using server key" : "none: web search fallback"}>
            <input
              id="fw-ch"
              type={show ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              placeholder={server?.hasServerCompaniesHouseKey ? "Leave blank to use COMPANIES_HOUSE_API_KEY" : "Paste your REST API key"}
              className={cx(inputClass, "font-mono text-[12.5px]")}
              value={settings.companiesHouseKey}
              onChange={(e) => updateSettings({ companiesHouseKey: e.target.value.trim() })}
            />
          </Field>
          <p className="text-[11.5px] leading-relaxed text-slate">
            Adds company status, filings, charges and directorships to SDR dossiers (and senior alumni). Without a key, Fieldwork searches the Companies House website instead. Get one free at developer.company-information.service.gov.uk.
          </p>
        </section>

        <section className="flex flex-col gap-2 border-t border-hairline pt-4">
          <div className="label-caps">Demo Mode</div>
          <div role="group" aria-label="Demo Mode" className="flex w-fit rounded-sm border border-hairline-strong p-0.5">
            {(
              [
                ["auto", "Auto"],
                ["on", "On"],
                ["off", "Off"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                aria-pressed={demoChoice === v}
                onClick={() => updateSettings({ demo: v === "auto" ? null : v === "on" })}
                className={cx("h-7 rounded-xs px-3 text-[12.5px] font-medium", demoChoice === v ? "bg-accent text-accent-ink" : "text-slate hover:text-ink")}
              >
                {l}
              </button>
            ))}
          </div>
          <p className="text-[12px] text-slate">
            Currently <strong className="text-ink">{demo ? "on" : "off"}</strong>. Auto turns it on when no API key is found. Demo Mode uses three fictional sample dossiers, simulated batch runs and offline debrief templates; nothing leaves your browser.
          </p>
        </section>

        <section className="flex flex-col gap-3 border-t border-hairline pt-4">
          <div className="label-caps">You</div>
          <Field label="Your first name" htmlFor="fw-caller" hint="used in scripts and sign-offs">
            <input id="fw-caller" className={inputClass} value={settings.callerName} onChange={(e) => updateSettings({ callerName: e.target.value })} />
          </Field>
          <Field label="SDR: what you sell, in one line" htmlFor="fw-sell">
            <input
              id="fw-sell"
              className={inputClass}
              placeholder="e.g. Tideline, an on-call platform that cuts alert noise"
              value={settings.offering.sdr}
              onChange={(e) => updateSettings({ offering: { ...settings.offering, sdr: e.target.value } })}
            />
          </Field>
          <Field label="Telethon: the fund or campaign" htmlFor="fw-fund">
            <input
              id="fw-fund"
              className={inputClass}
              placeholder="e.g. The Annual Fund: hardship bursaries and wellbeing"
              value={settings.offering.telethon}
              onChange={(e) => updateSettings({ offering: { ...settings.offering, telethon: e.target.value } })}
            />
          </Field>
        </section>

        <section className="flex items-center justify-between border-t border-hairline pt-4">
          <div>
            <div className="label-caps">Theme</div>
            <p className="text-[12px] text-slate">Paper (light) or ink (dark). Auto follows your system.</p>
          </div>
          <div role="group" aria-label="Theme" className="flex rounded-sm border border-hairline-strong p-0.5">
            {(
              [
                [null, "Auto"],
                ["light", "Paper"],
                ["dark", "Ink"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={l}
                aria-pressed={settings.theme === v}
                onClick={() => updateSettings({ theme: v })}
                className={cx("h-7 rounded-xs px-3 text-[12.5px] font-medium", settings.theme === v ? "bg-accent text-accent-ink" : "text-slate hover:text-ink")}
              >
                {l}
              </button>
            ))}
          </div>
        </section>
      </div>
    </Dialog>
  );
}
