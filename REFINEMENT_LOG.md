# Refinement log

Three-agent loop. **A** = Cold Caller (UX and copy realism), **B** = Red Team (edge cases, security, resilience), **C** = Overseer and lead engineer (gatekeeper and builder). C's DNA gate: no new dependencies, no new popups, no visual clutter, and keep the Alabaster / Oxford Green editorial look and the core workflow. Each cycle passes `npm run build`, `npm run lint`, `tsc --noEmit` and `npm test` with zero errors before it's committed.

---

## Cycle 1 · 08/12/2026

### A · Cold Caller: friction log
1. Scripts still say "[Caller name]" / "[Your name]" even after you've set your name in Settings, so you have to edit every script before reading it.
2. After logging a debrief you have to scroll back to the top to reach "Next prospect", which costs time between calls.
3. The opener, the script you need first, sits about 1,000px down. The section links at the top scroll away, so you can't jump back.
4. The Isla opener asks "Is now an OK time?" and then carries straight on: on a live call you'd talk over their answer. It has no pause cues.
5. "I saw you were a Geographer" sounds like you looked her up; "Your record says…" is honest and natural.
6. All UI copy was checked for American spellings: none found (every hit was a CSS class name).

### B · Red Team: bug list
1. **At 390px the header overflows by 267px.** About, Settings and **Lock** fall off-screen: an accessibility bug, and on a shared phone a security one.
2. The server accepts a **bare name** (`{fullName: "Jo Bloggs"}` and nothing else). Only the browser enforced the anchor rule, so a direct API call could break the identity lock.
3. A body over 1MB returns "wasn't valid JSON", which is misleading.
4. If `researchRecord` ever throws unexpectedly, the prospect stays on "Researching" forever and the form button stays on "Researching…".
5. Double-clicking "Try again", or re-running a prospect the queue is already processing, starts a second paid API call for the same prospect.
6. A saved dossier from an older schema version would crash the whole page on load: there was no validation and no error boundary.
7. If browser storage is full, saves fail silently and work is lost without warning.
8. The mode and Settings switches used `role="radio"` without arrow-key handling, so the ARIA promised behaviour that wasn't there.
9. Power Hour rows that are only a name would fail one by one on the server, after the caller had pressed Run.
10. Tested and holding: no or wrong passcode (401, then 429 after 10 attempts), bad JSON, empty name, bad mode, path-like model slug (`../../etc`), 35,000-character paste with a fake key, wrong outcome on the debrief route. No `any` in the codebase; the 5 `as unknown as` casts all sit at the SDK boundary.

### C · Overseer: decisions
**Approved and built**
- B1: the header wraps below 900px and is only sticky on wide screens; the nav scrolls sideways if needed; buttons don't break across lines. Now 0px overflow at 390, 899 and 1280.
- B2: the server rejects bare names with a clear message (shared `hasAnchor()` used by the form and the route).
- B3: an honest "too large" message.
- B4, B5: `researchRecord` has a catch-all (status → Failed with a message), an in-flight guard per prospect, and `try/finally` on every busy flag.
- B6: saved dossiers are schema-checked on load (a bad one becomes "Failed: research again"), plus a small `ErrorBoundary` around the dossier panel so one bad record can't blank the app.
- B7: a thin warning bar appears only when storage is full.
- B8: `aria-pressed` toggle buttons instead of fake radios.
- B9: Power Hour preview flags name-only rows, highlights the missing cell and disables Run until fixed.
- A1: `[Caller name]` / `[Your name]` are swapped for your name live (Reset and Copy use the personalised text).
- A2: **"Save & next prospect →"** is the primary debrief action, with a quiet "Save only".
- A3: the section bar (A · Before / Scripts / B · During / C · After + Next prospect) is sticky, with a new Scripts anchor. No new elements; the existing bar just stays put.
- A4, A5: fixture openers rewritten with "…" pause cues and honest "your record says"; the research prompt now asks for spoken-friendly scripts with "…" after any question that needs an answer.

**Vetoed**
- ⌘Enter doing double duty (format, then save) in the debrief: too clever, and risks saving by accident.
- A floating "objections" bar pinned to the bottom of the screen: adds clutter; keys 1–4 already open and scroll to the drawer.
- Defaulting the debrief outcome to "No Answer": guessing wrong is worse than one click.

**Gate:** build ✓ · lint ✓ · tsc ✓ · tests 54/54 ✓ (8 new: route red-team, anchors, placeholders, corrupt-storage migration). Verified in Chrome: no overflow at 390/899/1280px, Power Hour → Save & next → next prospect, bare-name batch blocked, personalised opener.

---

## Cycle 2 · 09/12/2026

### A · Cold Caller: friction log
1. Read aloud, several pivots and both voicemail templates had **semicolons**, which you can't say. "Makes sense; most teams…" reads fine but stumbles on the phone. Marcus's transition to the ask had one too.
2. "If easier, call me back" is clunky. "Nothing urgent: I was hoping…" is written, not spoken.
3. **The email templates pasted your first rough note into the prospect's email** ("…your time at Ashworth, especially happy to give £20/month"). Any real note reads badly there.
4. At the moment of the ask, the suggested ask size is a long scroll away in the Landmines card, so you have to look up mid-sentence.
5. When Power Hour prospects fail (no key, timeout), you have to re-add them by hand to retry.

### B · Red Team: bug list
1. The rate limiter keyed on the first `x-forwarded-for` entry, which a client can set, so rotating it would dodge the wrong-passcode limit. Vercel's `x-real-ip` can't be spoofed there.
2. The debrief "Formatting…" state had no `finally`, so an unexpected throw would leave it stuck.
3. A dialog inside the History drawer (Clear all data) didn't stop its Tab presses bubbling up, so the drawer's focus trap fought it.
4. Screen readers heard "Build dossier Control return" because the keyboard hints inside buttons weren't hidden from them. There was no `aria-keyshortcuts`.
5. The cold-email "Regenerated once" note showed even when the tighten call returned nothing usable.
6. The Anthropic error mapping (invalid key, no credit, model not found, 429, 529, timeout, key redaction) had no tests.
7. Hook rank numerals (very low-contrast hairline grey) were read out as stray digits; the ordered list already conveys rank.

### C · Overseer: decisions
**Approved and built**
- A1, A2: spoken lines rewritten (no semicolons, contractions, "…" pause cues); the voicemail scripts now sound spoken. A test enforces "no semicolons in spoken copy" across all fixtures and voicemail templates.
- A3: templates no longer echo raw notes into emails; the notes still go into the CRM record, where they belong.
- A4: under **Transition to the ask**, one hint line: "Then pause and let them answer. Your suggested ask (don't read out): £25–£40 a month…". It reuses the existing hint slot, so nothing new is on screen.
- A5: a **Retry failed (n)** button, shown only when something failed and the run isn't going.
- B1: `x-real-ip` first. B2: `try/finally`. B3: inner-dialog Tab `stopPropagation`. B4: hint `<kbd>`s are `aria-hidden`, and buttons carry `aria-keyshortcuts`. B5: "regenerated" is only claimed if the text changed. B7: rank numerals `aria-hidden`.
- B6: 5 new tests (error mapping and key redaction, IP preference, spoken-copy and banned-phrase checks across every outcome and mode).

**Vetoed**
- Replacing `window.confirm` for per-item delete with a custom dialog: more UI and code for the same safety.
- Upstash / Vercel KV rate limiting: a new dependency and service; in-memory is adequate for a passcode-gated single-user tool.
- A "rehearse mode" that reads scripts aloud with text-to-speech: scope creep.

**Gate:** build ✓ · lint ✓ · tsc ✓ · tests 59/59 ✓. Verified in Chrome: the ask hint renders under the transition; with Demo off and no key, Power Hour fails cleanly ("2 of 2 done, 2 failed") and shows Retry failed; no page errors.

---

## Cycle 3 · 09/12/2026

### A · Cold Caller: friction log
1. After a single lookup the form keeps the last prospect's eight fields, so before the next one you clear each by hand. That's the biggest time sink between single calls.
2. A prospect left unresearched by a refresh says "Waiting in the queue" even when it was never in a queue.

### B · Red Team: bug list
1. **Script edits could be lost.** Each script block saves 400ms after you stop typing, and its cleanup *cancelled* that pending save. If the block unmounted inside the window (e.g. the next prospect was still "Researching"), the edit vanished. Reproduced, fixed, and verified in Chrome by editing and immediately pressing Next prospect.
2. Source links from search results and stored records went straight into `href`. Anthropic returns http(s), but a tampered or corrupted record could carry `javascript:`. Now defence in depth.
3. No Content-Security-Policy. The page holds an API key (if saved in Settings), so anything injected could send it elsewhere.
4. A paste over 500,000 characters produced zod's raw "Too big: expected string to have <=500000 characters".
5. Debrief notes over the server's 6,000-character limit were rejected silently (falling back to the template), with no limit shown in the textarea.
6. Checked and fine: no `dangerouslySetInnerHTML` except the static theme script; all external links use `rel="noopener noreferrer"`; the runner can't double-process a prospect (Cycle 1 guard).

### C · Overseer: decisions
**Approved and built**
- A1: the form clears as soon as a lookup starts. The prospect's details live on its record (Try again and "Wrong person? Re-run" still work), and ⌘K puts you straight back in the name field.
- A2: wording changed to "Not researched yet."
- B1: a pending edit is now flushed on unmount, not dropped.
- B2: `safeHref()` lets only http(s) URLs into an `href`; the email `mailto:` is encoded.
- B3: a production-only CSP: `connect-src 'self'` (the page can only talk to its own server), `frame-ancestors 'none'`, `object-src 'none'`, `base-uri` and `form-action` locked to self. Verified: header served, zero console errors, full demo flow works.
- B4: a plain-English message for absurd pastes. B5: `maxLength={6000}` on debrief notes.
- 3 new tests: `safeHref`, the CSP header in production, the paste-limit message.

**Vetoed**
- Nonce-based CSP (dropping `'unsafe-inline'` for scripts): needs middleware and makes every page dynamic. With `connect-src 'self'`, exfiltration is already blocked, which is the threat that matters here.
- Letting a second single lookup start while one is still running: doubles the cost if the caller is impatient, and the queue already covers batch work.
- A "Copy subject + body together" button for the cold email: email clients take them as separate fields anyway.

**Gate:** build ✓ · lint ✓ · tsc ✓ · tests 62/62 ✓.

---

## Cycle 4 · 09/12/2026

### A · Cold Caller: friction log
1. **Real call lists come from a CRM, and Power Hour couldn't read them.** SDRs export from Salesforce or HubSpot (First Name / Last Name in separate columns, "Account Name", "Job Title"); telethon teams export from Raiser's Edge ("Preferred Name", "Surname", "Class Year", plus an ID column). Probed with realistic headers: Salesforce and HubSpot gave **0 rows**, and Raiser's Edge produced a prospect called "Constituent ID" and another called "10023".
2. In a header-less telethon paste (Name, Grad Year, Role, …), the role landed in the company slot.
3. The Power Hour hint didn't say which exports it accepts.

### B · Red Team: bug list
1. Computed WCAG contrast for every text/background token pair in both themes. Everything passes AA (5.8:1 to 17:1) **except placeholder text at 3.3:1 (light) and 3.6:1 (dark)**, and the placeholders carry real format hints ("2004", the LinkedIn URL shape).
2. A keyboard-only pass through a dossier in both themes: every stop shows the accent focus ring and the order follows the reading flow. But screen readers heard a dozen identical "Copy" buttons.

### C · Overseer: decisions
**Approved and built**
- A1: header mapping rewritten as a table of real-world column names (Salesforce, HubSpot, Raiser's Edge, calling-platform CSVs). First + last name columns are joined, and unknown columns such as IDs are ignored. 4 new tests use realistic export snippets.
- A2: if the second column is a year, the next text column is treated as the role.
- A3: one clause added to the existing hint ("…Salesforce, HubSpot or Raiser's Edge exports paste straight in").
- B1: placeholders now use full slate (6.7:1 light / 6.0:1 dark).
- B2: copy buttons have specific accessible names ("Copy cold email · body", "Copy pivot", "Copy phone"…); the visible "COPY" label is unchanged.

**Vetoed**
- Adding axe-core or Playwright as dev dependencies for automated a11y tests: new dependencies. The contrast audit and keyboard pass were done with tooling already in the sandbox.
- A column-mapping UI ("which column is the name?"): an extra step and screen. The preview table already lets you correct any cell.

**Gate:** see the commit; all four checks pass (tests 66/66).

---

## Cycle 5 · 09/12/2026

### B · Red Team: bug list (live engine)
1. **The model-output schema was brittle about format.** Probing with realistic near-misses from a real model: lowercase `"high"` confidence, `"Business trigger"` casing, three objections instead of four, 13 verified facts (cap 12), `null` for `currentRole`, `null` sensitivities. **Six of seven failed validation.** Each failure costs a paid repair call (and time from the 60-second budget), and if the repair drifts the same way, the whole dossier is lost with a "couldn't read" error, all over cosmetics.
2. Docs drift: HANDOFF still said 46 tests and "no GitHub repo"; the README didn't mention Save & next, Retry failed, CRM exports or name personalisation.

### A · Cold Caller
- Fewer, slower or failed dossiers is the most expensive friction of all on a live Power Hour. Agreed with B1 as the top priority. No new UI items this cycle.

### C · Overseer: decisions
**Approved and built**
- B1: the model-output schema is now *forgiving about format, strict about content*. Enums are matched without regard to case, spaces or underscores; over-long lists are capped, not rejected; `null` becomes an empty string or list; one to six objections and one to three rapport questions are accepted (the UI already copes, and keys 1–4 only map to pills that exist). Still rejected: a missing snapshot, no objections, a nonsense confidence ("certain"), the wrong mode's scripts. 5 new regression tests.
- B2: README (How to use it) and HANDOFF (test count, repo location, refinement summary) brought up to date.

**Vetoed**
- Retrying the research call itself when validation fails: the repair call is cheaper and faster; a second full web-search run could exceed the 60-second limit.
- Loosening `name`, `snapshot` or the scripts to accept empty values: those *are* the content; failing loudly is right.

**Gate:** build ✓ · lint ✓ · tsc ✓ · tests 71/71 ✓.

---

## Cycle 6 · 09/12/2026

### B · Red Team: bug list
1. The AI debrief parser had the same brittleness Cycle 5 fixed for research: `null` for an unused field (e.g. `voicemailScript: null` on a connected call) failed validation and dropped back to the offline template with a warning, so a good AI answer was thrown away.
2. The AI debrief path had no tests at all (mocked client). Added: nulls, fenced JSON with missing optional parts (fills from the template), banned phrases flagged in the email, and empty CRM notes giving a clean `parse_failed`.

### A · Cold Caller: friction log (full visual pass, both themes, after five cycles of changes)
1. On a phone the sticky section bar wrapped each label onto two lines ("A · / Before").
2. Isla's transition to the ask ends on a question with no "…" pause cue, unlike every other spoken line now.
3. "Fill an example" was random, so it often showed the same fixture twice in a row.
4. Looked fine: dark Power Hour preview (with a Salesforce export and a name-only row flagged in amber), personalised SDR scripts ("Sam"), 57/75 words, 152/200 characters, the open objection pivot, the suggested ask under the transition. No console or page errors in either theme. 0px overflow at 390/899/1280px.

### C · Overseer: decisions
**Approved and built**
- B1: the debrief schema is forgiving about format (`nullish` → empty) and strict about content (CRM notes required). B2: 4 new tests.
- A1: the section bar is a single line that scrolls sideways on narrow screens. A2: pause cue added. A3: examples cycle in order.
- Screenshots in `screenshots/` refreshed: 6 screens × 2 themes (dossier, scripts, objection, SDR scripts, Power Hour with a CRM export, phone).

**Vetoed**
- Changing the body font so "…" looks more distinct from "...": it touches the whole design system for a glyph detail; the pause still reads as a pause.
- Making the Power Hour preview table wider than the left panel: it already scrolls sideways, and widening would break the split-screen layout.

**Gate:** build ✓ · lint ✓ · tsc ✓ · tests 75/75 ✓.
