# Handoff

## Run it

```bash
npm install
cp .env.example .env.local     # set APP_PASSCODE; ANTHROPIC_API_KEY is optional
npm run dev                    # http://localhost:3000  (passcode demo1234 if unset)
```

Checks (all pass with zero errors at handoff):

```bash
npm run build        # production build
npm run lint         # ESLint (next/core-web-vitals + TypeScript rules)
npx tsc --noEmit     # strict type-check (also: npm run typecheck)
npm test             # Vitest: 75 tests across 11 files
```

Deploy: push to GitHub, import into Vercel, set `APP_PASSCODE` (and optionally `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`) under Settings → Environment Variables. Full steps in README.md.

## What's done

All six milestones from the brief.

- **Design system:** warm-paper "editorial dossier" look in light and dark ("ink") themes; Newsreader / Inter / JetBrains Mono via `next/font`; hairlines, 4–6px corners, one green accent; theme saved and follows `prefers-color-scheme` on first load. Works at 1280px; stacks below 900px.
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

## Refinement cycles

After the build, a three-agent refinement loop (Cold Caller, Red Team, Overseer) ran in cycles. Each cycle's findings, vetoes and changes are in `REFINEMENT_LOG.md`. Highlights: works on a phone-width screen; the server enforces the no-bare-name rule; nothing can get stuck on "Researching"; script edits can't be lost; a production Content-Security-Policy; Salesforce, HubSpot and Raiser's Edge exports paste straight into Power Hour; Save & next prospect; scripts that are easier to say out loud; and model output that's forgiving about format, so fewer paid repair calls.

## What's stubbed or simulated

- **Demo Mode** returns fixtures rather than researching. A lookup for any other name shows a fixture, clearly labelled.
- **The recorded API responses in `tests/fixtures/`** were hand-built to the exact block shapes in the SDK's type definitions (server_tool_use, web_search_tool_result, citation-split text, pause_turn). No API key was available overnight, so they aren't captures of a live call. The first real dossier you run is the true end-to-end test of the live path.

## Known limitations

- **The live research output hasn't been tested on real prospects yet** (no key in the sandbox). Prompt quality, tone and timing should be reviewed on 5–10 real lookups. If a dossier ever comes back malformed, the repair call and the typed error should catch it.
- **The 60-second limit is tight** for five searches plus a long JSON answer. If you see timeouts, turn on Vercel Fluid Compute and raise `maxDuration` in each `app/api/*/route.ts` and `ROUTE_BUDGET_MS` in `lib/server/anthropic.ts` (comments mark the spots), or add a clue so fewer searches are needed.
- **Rate limiting is in memory**, so each Vercel instance counts separately. It's fine for one user; use Upstash or Vercel KV if it's ever shared widely.
- **Data is browser-only:** there's no sync between devices, and clearing browser data deletes it. Export regularly.
- **LinkedIn URLs aren't fetched** (LinkedIn blocks it). Paste the profile text for best results.
- **An API key saved in Settings sits in this browser's localStorage.** That's fine on your own laptop, but use the Vercel env var instead on anything shared.
- **The History date pickers follow the browser's locale** (DD/MM/YYYY on a UK browser).
- Code lives at `github.com/matthewmoretta/fieldwork` (`main`), one commit per milestone and per refinement cycle.
