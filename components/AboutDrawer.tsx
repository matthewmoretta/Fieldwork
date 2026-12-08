"use client";

import type { ReactNode } from "react";
import { Drawer } from "./ui";

function Section({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-b border-hairline px-6 py-7 md:grid-cols-[120px_1fr] md:px-8">
      <div className="font-mono text-[11px] text-slate">§{n}</div>
      <div>
        <h3 className="font-serif text-[24px] leading-tight text-ink">{title}</h3>
        <div className="mt-3 flex flex-col gap-3 text-[14px] leading-[1.65] text-ink [&_li]:ml-4 [&_li]:list-disc [&_strong]:font-semibold [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5">{children}</div>
      </div>
    </section>
  );
}

export function AboutDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Drawer open={open} onClose={onClose} title="About Fieldwork" kicker="How it works, in plain English" width={820}>
      <div className="bg-sheet">
        <div className="border-b border-hairline px-6 py-8 md:px-8">
          <p className="max-w-[60ch] font-serif text-[21px] leading-[1.45] text-ink">
            Fieldwork turns a name and a few clues into a one-page call dossier: who this person is, what to say first, what not to say, and what to do when they push back. It&apos;s built for two kinds of caller: students on a university telethon, and B2B sales development reps.
          </p>
        </div>

        <Section n="1" title="The sales methodology">
          <p>
            Every dossier follows the shape of a real call: <strong>before</strong> (a 30-second brief), <strong>during</strong> (instant objection handling) and <strong>after</strong> (clean notes and a follow-up). The aim is a better conversation, not a cleverer script.
          </p>
          <ul>
            <li>
              <strong>Permission-based openers.</strong> SDR calls start by admitting it&apos;s a cold call and asking for 30 seconds. It lowers the guard and respects the buyer&apos;s time.
            </li>
            <li>
              <strong>Right-sized asks.</strong> SDRs ask for a 15-minute conversation, not a demo. Telethon callers get a suggested gift range for their own reference, never to read out.
            </li>
            <li>
              <strong>Rapport before the ask.</strong> Telethon scripts lead with the person&apos;s own time at university, calibrated to their graduation era and career stage.
            </li>
            <li>
              <strong>No filler.</strong> Phrases like “I hope this finds you well” and “circle back” are banned in the prompt and caught by a code check if they slip through.
            </li>
          </ul>
        </Section>

        <Section n="2" title="Identity verification: never the wrong person">
          <p>The most expensive mistake in pre-call research is confidently describing the wrong person. Fieldwork guards against it in layers:</p>
          <ul>
            <li>
              <strong>No bare-name searches.</strong> Every search pairs the name with at least two anchors: company, university, city, graduation year or job title.
            </li>
            <li>
              <strong>Your paste is ground truth.</strong> A pasted LinkedIn profile or CRM record outranks anything found on the web. Search only enriches it.
            </li>
            <li>
              <strong>A confidence rating with a reason.</strong> High, Medium or Low. Low shows a prominent warning and the scripts avoid personal claims entirely.
            </li>
            <li>
              <strong>Facts are kept apart from guesses.</strong> Verified facts carry a source; educated inferences are labelled as such.
            </li>
            <li>
              <strong>Links are checked in code.</strong> Every source link must appear in the actual search results Anthropic returned, or in your paste. If it doesn&apos;t, the link is removed and the “fact” is downgraded to an inference. This stops made-up URLs.
            </li>
            <li>
              <strong>Wrong person?</strong> Add a clue on the dossier and re-run.
            </li>
          </ul>
        </Section>

        <Section n="3" title="Signal-led outreach">
          <p>
            Good outreach connects a <strong>recent, verifiable signal</strong> to a <strong>plausible problem</strong> and asks <strong>one easy question</strong>. Fieldwork ranks three hooks from strongest to weakest and tags each:
          </p>
          <ul>
            <li>
              <strong>Business Trigger:</strong> funding, hiring, a launch, a leadership change, results, expansion.
            </li>
            <li>
              <strong>Human Hook:</strong> a talk they gave, an article they wrote, their university society or subject.
            </li>
          </ul>
          <p>Each hook shows its source date; anything older than 12 months is flagged as possibly stale. Cold emails are kept under 75 words (counted in code, regenerated once if over) and LinkedIn notes under 200 characters.</p>
        </Section>

        <Section n="4" title="Workflow architecture">
          <ul>
            <li>
              <strong>Front end:</strong> a Next.js app. Dossiers, queues and call logs are stored only in your browser.
            </li>
            <li>
              <strong>Research:</strong> one server call per prospect to Claude with Anthropic&apos;s web search tool (up to five searches). The server joins the response&apos;s many text blocks, extracts the JSON, validates it against a strict schema, and makes one cheap repair call if needed.
            </li>
            <li>
              <strong>Objection pivots</strong> are generated in that same call, so they appear instantly mid-call with no waiting.
            </li>
            <li>
              <strong>Power Hour</strong> runs up to 15 prospects one after another from the browser, with live progress, one automatic retry each, pause and cancel, and it resumes after a refresh.
            </li>
            <li>
              <strong>Debrief:</strong> rough notes become CRM or donor-database notes plus a follow-up email, voicemail script or next-attempt reminder. Offline templates in Demo Mode; AI-polished with a key.
            </li>
            <li>
              <strong>Time limits:</strong> each request has a 60-second budget, with the AI call timing out just under it so a slow search fails with a clear message.
            </li>
          </ul>
        </Section>

        <Section n="5" title="Safeguards">
          <ul>
            <li>
              <strong>Professional information only.</strong> Work history, company news, published talks and the record you supply. Never family, health, home address, personal social media, religion or politics.
            </li>
            <li>
              <strong>No “I looked you up”.</strong> Telethon hooks stick to the alumni record, because most alumni are private individuals.
            </li>
            <li>
              <strong>Respect the no.</strong> Telethon pivots for hardship thank the person and close gracefully, in line with the Fundraising Regulator&apos;s Code of Fundraising Practice.
            </li>
            <li>
              <strong>Prompt-injection resistant.</strong> Pasted text and web pages are treated as data, never instructions.
            </li>
            <li>
              <strong>Locked down.</strong> Every API route checks a passcode on the server with a constant-time comparison, and is rate-limited per IP. Keys, passcodes and prospect details are never logged.
            </li>
            <li>
              <strong>Your responsibilities.</strong> Check the TPS and CTPS before cold calling, follow UK GDPR and PECR, and don&apos;t keep prospect data on shared computers.
            </li>
          </ul>
        </Section>
        <p className="px-6 py-6 font-mono text-[11px] text-slate md:px-8">Fieldwork · Demo data is entirely fictional.</p>
      </div>
    </Drawer>
  );
}
