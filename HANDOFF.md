# Handoff

## Run it

```bash
npm install
cp .env.example .env.local     # set APP_PASSCODE; every AI, search, database and Companies House key is optional
npm run dev                    # http://localhost:3000  (any passcode works locally until APP_PASSCODE is set)
```

Checks (all pass with zero errors at handoff):

```bash
npm run build        # production build
npm run lint         # ESLint (next/core-web-vitals + TypeScript rules)
npx tsc --noEmit     # strict type-check (also: npm run typecheck)
npm test             # Vitest: 193 tests across 18 files
```

Deploy: push to GitHub, import into Vercel, set `APP_PASSCODE` (and optionally `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`) under Settings → Environment Variables. Full steps in README.md.

## What's done

All six milestones from the brief.

- **Design system:** obsidian dark workspace by default (`#09090B` page, `#111113` / `#16161A` surfaces, `rgba(255,255,255,0.08)` hairlines, `#F4F4F6` / `#A1A1AA` text), with a matching neutral light theme. Type: Plus Jakarta Sans for display (tracking −0.025em), Inter for UI and body, and JetBrains Mono only for phone numbers, emails, keyboard keys and API-key fields, all self-hosted via `next/font/local`. 14px cards, pill badges, 9px controls, a white primary button, and a periwinkle accent for verified and active states. The theme is saved; it starts dark. Works at 1280px; stacks below 900px.
- **Security:** passcode checked on every API route (constant-time, SHA-256 + `timingSafeEqual`); per-IP in-memory rate limiting; production banner when `APP_PASSCODE` is unset; nothing sensitive is logged; security headers set.
- **Settings:** API key and model slug saved in this browser, falling back to env; **Test key** reports invalid key, no credit, model not found, and so on (verified against the real Anthropic API from the build sandbox: a fake key correctly returned "Invalid API key").
- **Demo Mode:** auto-on with no key; three fictional dossiers (2023 graduate, 2004 Finance Director, UK SaaS VP Engineering); simulated batch delays; offline debrief templates; "Demo" badge.
- **`/api/research`:** official SDK with server-side web search (`web_search_20250305`, `max_uses: 5`); concatenates all text blocks; strips fences; extracts the outermost JSON; validates with zod; one no-tools repair call; `pause_turn` continuation; typed errors; 30,000-character paste truncation with a notice; identity-lock, privacy and prompt-injection rules in the system prompt; **server-side link verification** (links not in the real results or the paste are dropped and facts downgraded to inferences); banned-phrase regex with UI flags; cold email word count in code with one regeneration, then a red badge; LinkedIn character counter; source dates and 12-month stale flags.
- **Dossier UI:** header with copyable `tel:` / `mailto:` pills, confidence badge with reason, Low-confidence warning, "Wrong person? Add clue & re-run"; snapshot; ranked hooks with type tags and sources; landmines, tone and ask size (Telethon range marked caller-only); facts vs inferences; editable scripts with copy buttons and "Copied ✓".
- **Objection drawer:** four pills generated in the main call (instant), keys 1–4, "Respect the no" note in Telethon mode.
- **`/api/debrief`:** four outcomes; CRM / donor notes plus follow-up email, or a voicemail script plus reminder, or a next-attempt reminder; AI-polished with a key, templates offline (and as a fallback if the AI call fails); saving updates the queue status.
- **Power Hour:** forgiving paste parser (headers optional; commas, tabs or semicolons; quoted fields), editable preview, max 15, sequential client-side run, one automatic retry, Pause / Resume / Cancel, `aria-live` progress, resume after refresh (tested), statuses Queued / Researching / Ready / Failed / Called / Booked / Skip, **Next prospect →**.
- **History:** search, plus filters by mode, status, confidence and date range; per-item delete; Clear all data with confirmation; Markdown and Excel-safe CSV export; "data lives only in this browser" note.
- **About drawer:** methodology, identity verification, signal-led outreach, architecture and safeguards, in plain English.
- **Shortcuts:** ⌘/Ctrl+K, →, 1–4, ⌘/Ctrl+Enter (research, Power Hour, debrief), ? overlay, Esc.
- **Docs:** README.md (local run, Vercel, .co.uk domain, adding £5 credit, cost per dossier, responsible use), DECISIONS.md, this file.
- **Screenshots** of six main screens in both themes (including a phone width) are in `screenshots/`.

## v2: OSINT and multi-source contact waterfall

- **Contact waterfall** (`lib/contacts.ts`, client-side): pulls every phone and email out of the paste box plus the manual fields. It normalises UK numbers to +44 (so `+44 7…`, `07…`, `0044…`, `+44 (0)…` and an exported `7700…` count as the same number), keeps extensions, and ignores dates, year ranges and URL IDs. Each contact is attributed to the nearest source label (Apollo, Lusha, Kaspr, LinkedIn, ZoomInfo, Cognism…), or to separate pasted blocks. Contacts are ranked: **Consensus (2+ sources)** › **Direct Mobile** › **Direct Line** › **Work Email** › **Personal Email** › **Switchboard / Generic**. Shown in the dossier header as copyable `tel:` / `mailto:` pills with their sources; a live "Found …" summary appears under the paste box. Phones and emails are redacted from the paste before it reaches the model.
- **`/api/verify-contact`:** passcode and rate limit as usual; `dns.promises.resolveMx` with a 3s timeout; handles null MX (RFC 7505), A-record-only domains, dead domains, reserved demo domains and timeouts; suggests fixes for typos (gmial.com, .con, .couk); caches by domain for 10 minutes and shares in-flight lookups.
- **Companies House** (`lib/server/companiesHouse.ts`): optional key in Settings or `COMPANIES_HOUSE_API_KEY`. In `/api/research` the lookup runs *before* the model (up to 6s): search, then profile, officers, filing history, charges and PSCs in parallel, then the matched officer's other appointments. The facts go to the model as a trusted `<companies_house>` block, and their URLs join the allowed-links list. Without a key, the SDR search plan includes a `site:find-and-update.company-information.service.gov.uk` query, and the model's `corporate` block is kept only if its links appear in the real search results. There's also a stand-alone `/api/companies-house` route behind the card's "Check Companies House" form.
- **Search plan:** SDR searches now target podcasts and video, first-person writing and code, commercial catalysts from the last 90 days and the UK company record. They stay within `max_uses: 5`, every query still carries two identity anchors, and the results go into a verified `footprint` list (unverified links are dropped). Telethon stays light: no podcast, GitHub or Companies House site searches. The API check runs only for senior alumni, and the card is marked caller-only.
- **Corporate & OSINT footprint card** in Before the call; Markdown and CSV exports include the best phone and email (with confidence) and the company number and status.
- **Demo fixtures** include a three-extension paste (Apollo, Lusha, Kaspr) for the SDR prospect, plus Companies House data (API source) and a public footprint. The 2004 Finance Director has a web-search-sourced company card and a mix of home line, business main line and email.

## v3: free-tier AI and search, B2B databases, Evidence-Weighted Contact Overseer

Branch: `feat/v3-free-osint-waterfall` (not merged to `main`, so Vercel builds a Preview Deployment first).

- **AI engine switcher** (`lib/server/llm.ts`): Anthropic Claude (unchanged; keeps its own web search), Google Gemini via AI Studio REST (no SDK), or any OpenAI-compatible API (Groq and OpenRouter presets). Provider, key and model come from Settings or env (`AI_PROVIDER`, `GEMINI_*`, `OPENAI_COMPAT_*`). **Test AI key** checks whichever provider is selected, with clear errors (bad key, unknown model, free-tier limit). Custom base URLs must be public https; private, localhost and metadata hosts are refused (no SSRF). Research, repair and tighten calls, debriefs and the Overseer tie-break all go through it.
- **Free search trio** (`lib/server/search.ts`): with Gemini or Groq/OpenRouter, `/api/research` builds anchored queries (identity, podcasts and video, own writing and code, 90-day catalysts, Companies House site if there's no key). It routes them to the best-suited configured engines (Tavily, Exa, Brave) and runs everything with `Promise.allSettled` and per-call timeouts, in parallel with Companies House. Results are deduplicated by URL, tagged with the engines that found them, capped at 24, and given to the model with contacts redacted. The existing URL check then drops any link not in that pool, the paste or the Companies House data. Engine statuses go into the dossier notes; phones and emails found in snippets are kept as `osintContacts` for the Overseer.
- **B2B databases** (`lib/b2b.ts` normalisers, `lib/server/b2bFetch.ts` calls): Apollo `people/match`, Prospeo `enrich-person`, Hunter `email-finder` (+ `email-verifier` for catch-all detection), Lusha `v2/person` (do-not-call flags honoured). Each runs with its own timeout under `Promise.allSettled`. **Test** buttons use free account endpoints where they exist (`/api/test-service`).
- **Evidence-Weighted Contact Overseer** (`lib/overseer.ts`, `/api/enrich-contact`): gathers candidates from the databases, the paste or bookmarklet dump, the manual fields and public snippets, then adds MX and verifier results. It merges identical values and scores them: consensus across independent providers, direct mobile above direct line above switchboard, MX-verified work email above unverified, current employer up, previous employer down, do-not-call and undeliverable to the bottom. An **Evidence Override** promotes an outlier when the majority is tied to a previous job (from database job histories or the pasted LinkedIn text), won't deliver, or is do-not-call, with a one-line reason. Only genuine ties go to an **AI cross-check**, which sees masked candidates (no digits, no local parts), can only pick existing ids, and has its reason shown. Results are saved on the prospect so database credits aren't spent twice; databases are queried only on **Check databases**, or automatically with Auto-enrich on.
- **Send to Fieldwork bookmarklet** (`lib/collector.ts`, `components/ExtensionCollector.tsx`): collects page title, URL, open shadow-DOM extension panels, readable frames, selected text and page text (≤30,000 characters). It opens Fieldwork with the text in the URL fragment, which moves straight into sessionStorage and out of the address bar and history. It pre-fills name, LinkedIn URL and the paste box in SDR mode.
- **Server-only keys (env fallback):** every service resolves *browser header first, then `process.env`* through one registry (`lib/server/env.ts`). It covers aliases (`BRAVE_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`), the AI_PROVIDER aliases (google, groq, openrouter, claude), and cleans stray quotes and newlines from pasted values. `/api/env-status` (behind the passcode) and `/api/status` return **booleans only**. The browser's pre-flight blocks a lookup only when neither Settings nor the server has a key for the provider in use. Settings shows an **env fallback** badge per service, re-checks the flags each time it opens, and enables every Test button for env-only keys. Gemini `AQ.*` keys go in the `x-goog-api-key` header (never the URL) and are redacted from error messages.
- **Public access (`feat/public-access`):** anyone with the link gets dossiers and debriefs without a passcode; **Owner sign-in** (`APP_PASSCODE`) adds contact databases, `/api/verify-contact`, key and service tests, the owner's Claude key and the owner's rate limits. `gate()` in `lib/server/guard.ts` decides access per route: a wrong passcode is a 401 (still slowed), not a silent fall-back to visitor. Visitors get 5 lookups / 10 min and 20 / day per IP, and a shared 150 / day on the server's keys (all env-tunable). They never resolve the owner's Anthropic key or a custom base URL for a server key, and their dossiers have `osintContacts: []`. `PUBLIC_ACCESS=off` restores the passcode-only behaviour.
- **Passcode:** the hard-coded `demo1234` fallback is gone. `APP_PASSCODE` lives only in the environment; if it's unset, production is locked (red banner) and local development is open (yellow banner).
- **Settings** is now in collapsible sections: AI engine, Free web search, Companies House, B2B databases, You, Demo Mode and theme.
- **Demo Mode** shows the Overseer story with sample database answers pushed through the real normalisers: three databases hold Priya's old Fernbrook email, Hunter has the current Halden one, so you get an Evidence Override; the phone has a three-provider consensus, and there's a do-not-call example.

## Refinement cycles

After the build, a three-agent refinement loop (Cold Caller, Red Team, Overseer) ran in cycles. Each cycle's findings, vetoes and changes are in `REFINEMENT_LOG.md`. Highlights: works on a phone-width screen; the server enforces the no-bare-name rule; nothing can get stuck on "Researching"; script edits can't be lost; a production Content-Security-Policy; Salesforce, HubSpot and Raiser's Edge exports paste straight into Power Hour; Save & next prospect; scripts that are easier to say out loud; and model output that's forgiving about format, so fewer paid repair calls.

## What's stubbed or simulated

- **Demo Mode** returns fixtures rather than researching. A lookup for any other name shows a fixture, clearly labelled.
- **The recorded API responses in `tests/fixtures/`** were hand-built to the exact block shapes in the SDK's type definitions (server_tool_use, web_search_tool_result, citation-split text, pause_turn). No API key was available overnight, so they aren't captures of a live call. The first real dossier you run is the true end-to-end test of the live path.

## Known limitations

- **Gemini, Groq/OpenRouter, Tavily, Exa, Brave, Apollo, Prospeo, Hunter and Lusha were all tested against mocked, shape-accurate responses**: none of them is reachable from the build sandbox. Request and response shapes follow each provider's current documentation (checked 09/12/2026). Use each **Test** button first, then run one real prospect per provider. Anything that fails is reported as a status line and never breaks the dossier.
- **Apollo mobiles** need a webhook (delivered minutes later), which a 60-second serverless request can't receive, so the adapter takes Apollo's work email, job history and company line.
- **The bookmarklet can't read protected extension frames** (a browser security rule). Selected text is always captured.
- **Vercel variables need a redeploy** to reach a deployment, and must be scoped to Preview as well as Production to reach a Preview URL. Settings re-reads the server flags each time it opens.
- **Free-tier rate limits** (Gemini in particular) can interrupt a long Power Hour; the queue's retry and "Retry failed" cover it.
- **Companies House and MX lookups were tested only against mocked responses**: neither service is reachable from the build sandbox. The response shapes follow the official API reference. The first real SDR lookup with a key is the end-to-end test; if anything looks off, the dossier still works without the card (failures are caught and noted).
- **Contact classification is heuristic.** A landline is a "Direct Line" only when it's labelled direct (DDI, "direct") or typed into the Direct phone field; otherwise it's treated as a switchboard. Personal email is shown, but ranked below work email.
- **The live research output hasn't been tested on real prospects yet** (no key in the sandbox). Prompt quality, tone and timing should be reviewed on 5–10 real lookups. If a dossier ever comes back malformed, the repair call and the typed error should catch it.
- **The 60-second limit is tight** for five searches plus a long JSON answer. If you see timeouts, turn on Vercel Fluid Compute and raise `maxDuration` in each `app/api/*/route.ts` and `ROUTE_BUDGET_MS` in `lib/server/anthropic.ts` (comments mark the spots), or add a clue so fewer searches are needed.
- **Rate limiting is in memory**, so each Vercel instance counts separately. It's fine for one user; use Upstash or Vercel KV if it's ever shared widely.
- **Data is browser-only:** there's no sync between devices, and clearing browser data deletes it. Export regularly.
- **LinkedIn URLs aren't fetched** (LinkedIn blocks it). Paste the profile text for best results.
- **An API key saved in Settings sits in this browser's localStorage.** That's fine on your own laptop, but use the Vercel env var instead on anything shared.
- **The History date pickers follow the browser's locale** (DD/MM/YYYY on a UK browser).
- Code lives at `github.com/matthewmoretta/fieldwork` (`main`), one commit per milestone and per refinement cycle.
