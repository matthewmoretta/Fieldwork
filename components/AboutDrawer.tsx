"use client";

import type { ReactNode } from "react";
import { Drawer } from "./ui";

function Section({ title, children }: { n?: string; title: string; children: ReactNode }) {
  return (
    <section className="border-b border-hairline px-6 py-7 md:px-8">
      <div className="max-w-[68ch]">
        <h3 className="font-display text-[19px] font-semibold leading-tight text-ink">{title}</h3>
        <div className="mt-3 flex flex-col gap-3 text-[14px] leading-[1.65] text-ink [&_li]:ml-4 [&_li]:list-disc [&_strong]:font-semibold [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5">{children}</div>
      </div>
    </section>
  );
}

export function AboutDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Drawer open={open} onClose={onClose} title="About Fieldwork" width={820}>
      <div className="bg-sheet">
        <div className="border-b border-hairline px-6 py-8 md:px-8">
          <p className="max-w-[60ch] text-[17px] leading-[1.6] text-ink">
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
              <strong>Links are checked in code.</strong> Every source link (hooks, facts, public footprint and Companies House findings) must appear in the actual search results Anthropic returned, in your paste, or in the official Companies House API response. If it doesn&apos;t, the link is removed and the “fact” is downgraded to an inference. This stops made-up URLs.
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

        <Section n="4" title="Multi-source contact waterfall">
          <p>
            SDRs often have three free browser extensions open (Apollo, Lusha, Kaspr) and each returns slightly different numbers. Paste all of them into one box and Fieldwork does the reconciliation, entirely in the browser and with no paid APIs:
          </p>
          <ul>
            <li>
              <strong>Extract and normalise.</strong> Every phone and email is pulled out. UK numbers are converted to one format, so <code className="font-mono text-[12.5px]">+44 7700 900123</code>, <code className="font-mono text-[12.5px]">07700 900123</code> and <code className="font-mono text-[12.5px]">0044 7700…</code> count as one number. Extensions are kept, and dates and LinkedIn IDs are ignored.
            </li>
            <li>
              <strong>Attribute.</strong> Each contact is tied to the source label nearest to it, or to separate pasted blocks when there are no labels.
            </li>
            <li>
              <strong>Rank.</strong> <em>Consensus (2+ sources)</em> first, then <em>Direct Mobile</em>, <em>Direct Line</em>, <em>Work Email</em>, <em>Personal Email</em>, and finally <em>Switchboard / Generic</em> (info@, sales@, main lines). The caller dials the top row first.
            </li>
            <li>
              <strong>Check email domains.</strong> A free DNS MX lookup confirms the domain actually receives email, and it flags typos (<em>gmial.com → gmail.com</em>) and dead domains.
            </li>
            <li>
              <strong>Minimise.</strong> Phone numbers and emails are removed from the paste before anything goes to the AI: research doesn&apos;t need them.
            </li>
          </ul>
        </Section>

        <Section n="5" title="UK Companies House intelligence">
          <p>
            With a free Companies House API key, every SDR dossier (and senior alumni in Telethon mode) gets a check against the official UK register <strong>before</strong> the AI writes a word:
          </p>
          <ul>
            <li>
              <strong>The company:</strong> status (Active, Dissolved…), incorporation date, registered-office city and SIC industry codes.
            </li>
            <li>
              <strong>Filing signals:</strong> overdue accounts or confirmation statements, new share allotments (often a funding round), new charges (secured lending), and directors joining or leaving.
            </li>
            <li>
              <strong>The person:</strong> whether they&apos;re a director or a person with significant control, since when, and their other active directorships. Dates of birth, nationality and addresses are never read into the dossier.
            </li>
            <li>
              <strong>No key?</strong> The research falls back to a targeted <code className="font-mono text-[12.5px]">site:find-and-update.company-information.service.gov.uk</code> search, and every fact must link to a page that search actually returned.
            </li>
          </ul>
          <p>
            Alongside it, the search plan targets a person&apos;s <strong>public footprint</strong>: podcast and video appearances, their own writing and code (blogs, Substack, GitHub), and commercial catalysts at their company in the last 90 days. These are the sources where people speak in their own words.
          </p>
        </Section>

        <Section n="6" title="The Evidence-Weighted Contact Overseer">
          <p>
            Contact databases disagree, and the majority is often wrong: three databases can all hold the email from someone&apos;s <em>last</em> job. The Overseer decides which number to dial and which address to send to, and explains why in one line.
          </p>
          <ul>
            <li>
              <strong>Gather everything.</strong> Apollo, Prospeo, Hunter and Lusha via their APIs; Apollo, Lusha and Kaspr panels via the paste box or the <em>Send to Fieldwork</em> bookmarklet; numbers and emails in public search snippets; DNS MX checks; and Hunter&apos;s verifier for catch-all domains.
            </li>
            <li>
              <strong>Vote fairly.</strong> Identical values are merged (+44 7… and 07… are one number) and every source is recorded. Consensus counts <em>independent</em> providers, so Apollo&apos;s API and Apollo&apos;s extension are one vote. Direct mobiles beat switchboards; MX-verified work emails beat unverified ones; do-not-call numbers and undeliverable addresses sink to the bottom.
            </li>
            <li>
              <strong>Override on evidence.</strong> When the majority is tied to a previous employer (from database job histories or the pasted LinkedIn text), won&apos;t deliver, or is on a do-not-call list, and a single outlier matches the <em>current</em> employer&apos;s domain, the outlier is promoted with an <strong>Evidence Override</strong> badge: <em>“Outlier selected: matches current employer domain; the 3-source majority address is linked to their previous role.”</em>
            </li>
            <li>
              <strong>AI only for real ties.</strong> If the rules can&apos;t separate two plausible contacts, an AI cross-check weighs them against the current employer, location and recent signals. It sees <em>masked</em> candidates (no digits, no full addresses), can only pick from them, and its one-line reason is shown.
            </li>
          </ul>
        </Section>

        <Section n="7" title="The £0 stack">
          <p>Fieldwork can run entirely on free tiers:</p>
          <ul>
            <li>
              <strong>AI:</strong> Google Gemini through Google AI Studio, or Llama models on Groq or OpenRouter. Claude remains an option and runs its own web searches.
            </li>
            <li>
              <strong>Search:</strong> Tavily, Exa and Brave run in parallel. Results are merged, tagged with the engine that found them, and every link is checked against what came back.
            </li>
            <li>
              <strong>Company record:</strong> the free UK Companies House API.
            </li>
            <li>
              <strong>Contacts:</strong> the free plans of Apollo, Prospeo, Hunter and Lusha, queried only when you ask, because they spend credits.
            </li>
          </ul>
          <p>Every outside call has its own timeout and runs under <code className="font-mono text-[12.5px]">Promise.allSettled</code>, so one slow or unconfigured service never breaks a lookup.</p>
        </Section>

        <Section n="8" title="Workflow architecture">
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

        <Section n="9" title="Safeguards">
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
              <strong>Public, with an owner sign-in.</strong> Anyone with the link can build dossiers on limited, rate-checked lookups; the site owner signs in with a passcode (kept only in the server&apos;s APP_PASSCODE, checked in constant time) for contact databases and email checks. API keys stay on the server: visitors never see them, can&apos;t use the owner&apos;s paid ones, and can&apos;t redirect them elsewhere. Public dossiers never include phone numbers or emails found on the web. Keys, passcodes and prospect details are never logged, and a custom AI base URL must be public https (no requests into private networks).
            </li>
            <li>
              <strong>Do-not-call respected.</strong> Numbers a database flags as do-not-call are marked and ranked last.
            </li>
            <li>
              <strong>Your responsibilities.</strong> Check the TPS and CTPS before cold calling, follow UK GDPR and PECR, and don&apos;t keep prospect data on shared computers.
            </li>
          </ul>
        </Section>
        <p className="px-6 py-6 text-[11.5px] text-slate md:px-8">Fieldwork · Demo data is entirely fictional.</p>
      </div>
    </Drawer>
  );
}
