"use client";

import { useEffect, useState, type ReactNode } from "react";
import { refreshEnvStatus, testKey, testService } from "@/lib/client/api";
import { aiConfigured, effectiveProvider, isDemo, isPublicVisitor, updateSettings, useStore } from "@/lib/client/store";
import type { AiProvider, Settings } from "@/lib/client/types";
import type { EnvFlags } from "@/lib/schema";
import { Button, Dialog, Field, cx, inputClass } from "./ui";

type ServiceName = Parameters<typeof testService>[0];

const NO_ENV: EnvFlags = { anthropic: false, gemini: false, openai: false, tavily: false, exa: false, brave: false, apollo: false, prospeo: false, hunter: false, lusha: false, companiesHouse: false };

function Section({ title, summary, children, open }: { title: string; summary: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-t border-hairline py-3 first:border-t-0 first:pt-0">
      <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 select-none">
        <span className="font-display text-[14px] font-semibold text-ink">
          <span aria-hidden className="mr-2 inline-block w-2 text-slate transition-transform group-open:rotate-90">
            ›
          </span>
          {title}
        </span>
        <span className="truncate text-[11.5px] text-slate">{summary}</span>
      </summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}

function Segmented<T extends string | null>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex w-fit flex-wrap rounded-xs border border-hairline bg-sheet p-0.5">
      {options.map(([v, l]) => (
        <button key={l} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={cx("h-7 rounded-xs px-3 text-[12.5px] font-medium", value === v ? "bg-accent text-accent-ink" : "text-slate hover:text-ink")}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** A secret field with an optional per-service Test button. */
function KeyField({
  id,
  label,
  value,
  field,
  placeholder,
  hint,
  show,
  service,
  serverHas,
}: {
  id: string;
  label: string;
  value: string;
  field: keyof Settings;
  placeholder: string;
  hint?: ReactNode;
  show: boolean;
  service?: ServiceName;
  serverHas?: boolean;
}) {
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const visitor = useStore((x) => isPublicVisitor(x));
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <Field
        label={label}
        htmlFor={id}
        hint={
          value ? (
            serverHas ? "browser key (overrides env)" : "saved in this browser"
          ) : serverHas ? (
            <span className="rounded-xs bg-accent-soft px-1.5 py-0.5 text-accent-text" title="A key is set in the server's environment variables (process.env). Its value is never sent to the browser.">
              env fallback
            </span>
          ) : (
            "not set"
          )
        }
      >
        <div className="flex gap-1.5">
          <input
            id={id}
            type={show ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            placeholder={serverHas ? "Blank = use the server's env key" : placeholder}
            className={cx(inputClass, "font-mono text-[12.5px]")}
            value={value}
            onChange={(e) => {
              setTest(null);
              updateSettings({ [field]: e.target.value.trim() } as Partial<Settings>);
            }}
          />
          {service && !visitor && (
            <Button
              size="md"
              disabled={busy || (!value && !serverHas)}
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await testService(service);
                  setTest({ ok: r.passed, text: r.message });
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "…" : "Test"}
            </Button>
          )}
        </div>
      </Field>
      {(hint || test) && (
        <p role="status" aria-live="polite" className={cx("text-[11.5px] leading-snug", test ? (test.ok ? "text-accent-text" : "text-danger") : "text-slate")}>
          {test ? test.text : hint}
        </p>
      )}
    </div>
  );
}

const GEMINI_PRESETS: [string, string][] = [
  ["gemini-2.5-flash", "2.5 Flash"],
  ["gemini-2.5-pro", "2.5 Pro"],
  ["gemini-3.5-flash-lite", "Flash (latest)"],
];
const OPENAI_PRESETS: { name: string; base: string; model: string }[] = [
  { name: "Groq", base: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  { name: "OpenRouter", base: "https://openrouter.ai/api/v1", model: "meta-llama/llama-3.3-70b-instruct:free" },
];

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore((x) => x.settings);
  const server = useStore((x) => x.serverStatus);
  const demo = useStore((x) => isDemo(x));
  const configured = useStore((x) => aiConfigured(x));
  const visitor = useStore((x) => isPublicVisitor(x));
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  // Server env-key flags (booleans only), from the latest status or env-status call.
  const env = useStore((x) => x.serverStatus?.env) ?? NO_ENV;
  const provider = useStore((x) => effectiveProvider(x));

  // Re-read the server's env flags whenever Settings opens (picks up new Vercel variables after a redeploy).
  useEffect(() => {
    if (open) void refreshEnvStatus();
  }, [open]);

  async function runTest() {
    setTesting(true);
    setTest(null);
    try {
      const r = await testKey();
      setTest(r.ok ? { ok: true, text: r.value.message } : { ok: false, text: r.error.message });
    } finally {
      setTesting(false);
    }
  }

  const demoChoice = s.demo === null ? "auto" : s.demo ? "on" : "off";
  const searchCount = [s.tavilyKey || env.tavily, s.exaKey || env.exa, s.braveKey || env.brave].filter(Boolean).length;
  const dbCount = [s.apolloKey || env.apollo, s.prospeoKey || env.prospeo, s.hunterKey || env.hunter, s.lushaKey || env.lusha].filter(Boolean).length;
  const providerLabel = provider === "gemini" ? "Gemini" : provider === "openai" ? "Groq / OpenRouter" : provider === "anthropic" ? "Claude" : "Auto";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Settings"
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={() => setShow((x) => !x)} aria-pressed={show}>
            {show ? "Hide keys" : "Show keys"}
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="flex flex-col">
        <Section title="AI engine" summary={`${providerLabel} · ${configured ? "ready" : "no key"}`} open>
          <Segmented<AiProvider | null>
            label="AI provider"
            value={s.aiProvider}
            onChange={(v) => {
              setTest(null);
              updateSettings({ aiProvider: v });
            }}
            options={[
              [null, "Auto"],
              ["gemini", "Gemini (free)"],
              ["openai", "Groq / OpenRouter"],
              ["anthropic", "Claude"],
            ]}
          />
          <p className="text-[11.5px] leading-relaxed text-slate">
            {s.aiProvider === null && provider
              ? `Auto: the server's AI_PROVIDER picks ${provider === "gemini" ? "Gemini" : provider === "openai" ? "Groq / OpenRouter" : "Claude"}.`
              : provider === null
              ? "Auto uses the first provider with a key (in Settings or on the server): Claude, then Gemini, then Groq / OpenRouter."
              : provider === "anthropic"
                ? "Claude runs its own web searches. Paid per use."
                : "Free tiers have no built-in web search, so Fieldwork runs the searches itself with the free search keys below."}
          </p>

          {(provider === "gemini" || provider === null) && (
            <>
              <KeyField id="fw-gemini" label="Gemini API key (Google AI Studio)" value={s.geminiKey} field="geminiKey" placeholder="AIza…" show={show} serverHas={env.gemini} hint="Free at aistudio.google.com → Get API key." />
              <Field label="Gemini model" htmlFor="fw-gemini-model">
                <div className="flex flex-wrap items-center gap-1.5">
                  <input id="fw-gemini-model" className={cx(inputClass, "w-56 text-[12.5px]")} placeholder="gemini-3.5-flash-lite" value={s.geminiModel} onChange={(e) => updateSettings({ geminiModel: e.target.value.trim() })} />
                  {GEMINI_PRESETS.map(([slug, l]) => (
                    <Button key={slug} size="sm" variant={(s.geminiModel || "gemini-3.5-flash-lite") === slug ? "secondary" : "ghost"} aria-pressed={(s.geminiModel || "gemini-3.5-flash-lite") === slug} onClick={() => updateSettings({ geminiModel: slug })}>
                      {l}
                    </Button>
                  ))}
                </div>
              </Field>
            </>
          )}

          {(provider === "openai" || provider === null) && (
            <>
              <Field label="OpenAI-compatible provider (base URL)" htmlFor="fw-oa-base">
                <div className="flex flex-wrap items-center gap-1.5">
                  <input id="fw-oa-base" className={cx(inputClass, "w-72 text-[12px]")} placeholder="https://api.groq.com/openai/v1" value={s.openaiBase} onChange={(e) => updateSettings({ openaiBase: e.target.value.trim() })} />
                  {OPENAI_PRESETS.map((p) => (
                    <Button key={p.name} size="sm" variant={s.openaiBase === p.base ? "secondary" : "ghost"} aria-pressed={s.openaiBase === p.base} onClick={() => updateSettings({ openaiBase: p.base, openaiModel: p.model })}>
                      {p.name}
                    </Button>
                  ))}
                </div>
              </Field>
              <KeyField id="fw-oa-key" label="API key" value={s.openaiKey} field="openaiKey" placeholder="gsk_… or sk-or-…" show={show} serverHas={env.openai} />
              <Field label="Model" htmlFor="fw-oa-model">
                <input id="fw-oa-model" className={cx(inputClass, "text-[12.5px]")} placeholder="llama-3.3-70b-versatile" value={s.openaiModel} onChange={(e) => updateSettings({ openaiModel: e.target.value.trim() })} />
              </Field>
            </>
          )}

          {(provider === "anthropic" || provider === null) && (
            <>
              <KeyField id="fw-key" label="Anthropic API key" value={s.apiKey} field="apiKey" placeholder="sk-ant-…" show={show} serverHas={env.anthropic} />
              <Field label="Claude model" htmlFor="fw-model" hint={`server default: ${server?.serverModel ?? "claude-sonnet-5-5"}`}>
                <input id="fw-model" className={cx(inputClass, "text-[12.5px]")} placeholder="claude-sonnet-5-5" value={s.model} onChange={(e) => updateSettings({ model: e.target.value.trim() })} />
              </Field>
            </>
          )}

          <div className="flex items-start gap-3">
            <Button onClick={runTest} disabled={testing || !configured}>
              {testing ? "Testing…" : "Test AI key"}
            </Button>
            <p role="status" aria-live="polite" className={cx("min-h-[1.5em] pt-2 text-[12.5px] leading-snug", test?.ok ? "text-accent-text" : "text-danger")}>
              {test?.text}
            </p>
          </div>
        </Section>

        <Section title="Free web search" summary={`${searchCount} of 3 set`}>
          <p className="text-[11.5px] leading-relaxed text-slate">Used with Gemini and Groq / OpenRouter. Every engine with a key runs at the same time; results are merged, tagged by engine and link-checked. Each Test uses one search.</p>
          <KeyField id="fw-tavily" label="Tavily" value={s.tavilyKey} field="tavilyKey" placeholder="tvly-…" show={show} service="Tavily" serverHas={env.tavily} hint="1,000 free searches a month at tavily.com." />
          <KeyField id="fw-exa" label="Exa" value={s.exaKey} field="exaKey" placeholder="Exa API key" show={show} service="Exa" serverHas={env.exa} hint="Semantic search: best for podcasts, Substack and speaker bios." />
          <KeyField id="fw-brave" label="Brave Search" value={s.braveKey} field="braveKey" placeholder="Brave subscription token" show={show} service="Brave" serverHas={env.brave} hint="Independent index; good for UK company pages." />
        </Section>

        <Section title="UK Companies House" summary={s.companiesHouseKey ? "set" : env.companiesHouse ? "env fallback" : "not set (web fallback)"}>
          <KeyField id="fw-ch" label="Companies House API key" value={s.companiesHouseKey} field="companiesHouseKey" placeholder="REST API key" show={show} service="CompaniesHouse" serverHas={env.companiesHouse} hint="Free at developer.company-information.service.gov.uk. Without it, Fieldwork searches the Companies House website." />
        </Section>

        {!visitor && (
        <Section title="B2B contact databases" summary={`${dbCount} of 4 set`}>
          <p className="text-[11.5px] leading-relaxed text-slate">
            The Overseer cross-checks these against your extension paste, public search snippets and MX checks. Lookups spend each provider&apos;s credits, so they run only when you press <em>Check databases</em> on a dossier, unless auto-enrich is on. Test buttons use free account checks where the provider has one.
          </p>
          <KeyField id="fw-apollo" label="Apollo.io" value={s.apolloKey} field="apolloKey" placeholder="Apollo API key" show={show} service="Apollo" serverHas={env.apollo} hint="Work email, employment history and company line. Apollo only sends mobiles by webhook, so they come from your extension paste." />
          <KeyField id="fw-prospeo" label="Prospeo" value={s.prospeoKey} field="prospeoKey" placeholder="Prospeo X-KEY" show={show} service="Prospeo" serverHas={env.prospeo} hint="Email and mobile. Mobile reveals cost 10 credits." />
          <KeyField id="fw-hunter" label="Hunter.io" value={s.hunterKey} field="hunterKey" placeholder="Hunter API key" show={show} service="Hunter" serverHas={env.hunter} hint="Email finder, plus the verifier for catch-all detection (half a credit each)." />
          <KeyField id="fw-lusha" label="Lusha" value={s.lushaKey} field="lushaKey" placeholder="Lusha api_key" show={show} service="Lusha" serverHas={env.lusha} hint="Email and phone, with do-not-call flags (honoured)." />
          <label className="flex items-start gap-2 text-[12.5px] text-ink">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={s.autoEnrich} onChange={(e) => updateSettings({ autoEnrich: e.target.checked })} />
            <span>
              Auto-enrich every new dossier
              <span className="block text-[11.5px] text-slate">Convenient for a Power Hour; spends database credits on every prospect.</span>
            </span>
          </label>
        </Section>
        )}

        <Section title="You" summary={s.callerName || "name not set"}>
          <Field label="Your first name" htmlFor="fw-caller" hint="used in scripts and sign-offs">
            <input id="fw-caller" className={inputClass} value={s.callerName} onChange={(e) => updateSettings({ callerName: e.target.value })} />
          </Field>
          <Field label="SDR: what you sell, in one line" htmlFor="fw-sell">
            <input id="fw-sell" className={inputClass} placeholder="e.g. Tideline, an on-call platform that cuts alert noise" value={s.offering.sdr} onChange={(e) => updateSettings({ offering: { ...s.offering, sdr: e.target.value } })} />
          </Field>
          <Field label="Telethon: the fund or campaign" htmlFor="fw-fund">
            <input id="fw-fund" className={inputClass} placeholder="e.g. The Annual Fund: hardship bursaries and wellbeing" value={s.offering.telethon} onChange={(e) => updateSettings({ offering: { ...s.offering, telethon: e.target.value } })} />
          </Field>
        </Section>

        <Section title="Demo Mode & theme" summary={`demo ${demo ? "on" : "off"}`}>
          <Segmented
            label="Demo Mode"
            value={demoChoice}
            onChange={(v) => updateSettings({ demo: v === "auto" ? null : v === "on" })}
            options={[
              ["auto", "Auto"],
              ["on", "On"],
              ["off", "Off"],
            ]}
          />
          <p className="text-[12px] text-slate">
            Currently <strong className="text-ink">{demo ? "on" : "off"}</strong>. Auto turns it on when no AI key is found. Demo Mode uses fictional sample dossiers and sample database answers, and nothing leaves your browser.
          </p>
          <Segmented
            label="Theme"
            value={s.theme}
            onChange={(v) => updateSettings({ theme: v })}
            options={[
              [null, "Auto"],
              ["light", "Paper"],
              ["dark", "Ink"],
            ]}
          />
        </Section>
      </div>
    </Dialog>
  );
}
