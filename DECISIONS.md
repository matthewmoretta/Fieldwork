# Decisions

One line per judgement call made while building unattended, with the reason.

1. **Next.js 16.5.1, React 19.3, Tailwind 4.3, zod 4.6, @anthropic-ai/sdk 1.18, all pinned exactly:** latest stable on 08/12/2026; exact pins so a redeploy can't pull in surprises.
2. **TypeScript 5.9.3, not 7.x:** eslint-config-next 16.5.1 declares support for TypeScript below 6.1, and the 7.x line is the new native compiler; 5.9 is the safe, fully supported choice.
3. **Web search tool `web_search_20250305`:** checked in the SDK's type definitions and Anthropic's docs. The newer 20260209/20260318 versions add "dynamic filtering" through code execution, which can hide result blocks from us and would weaken the "every link must be in the real search results" check. The basic version works on every model.
4. **Fonts self-hosted through `next/font/local` (Fontsource OFL files), not `next/font/google`:** same next/font optimisation, no build-time call to Google (blocked in the build sandbox), and no third-party font request at runtime, which is nicer for GDPR.
5. **Production with no APP_PASSCODE still uses `demo1234`, with a loud red banner:** the spec's banner wording ("No passcode set, using demo1234") implies the fallback stays active, and a usable app with a warning beats a locked-out one. The banner is driven by an unauthenticated `/api/config` that returns only a boolean.
6. **Passcode kept in `sessionStorage`, not `localStorage`:** closing the tab re-locks the app, which suits shared or semi-shared machines.
7. **Lock screen verifies via `/api/status`:** the same server-side passcode check as every other route, so there's one source of truth.
8. **Failed passcode attempts have their own, tighter rate limit (10/min per IP):** slows guessing without affecting normal use.
9. **Rate limits: research 12/min, debrief 30/min, test-key 10/min, status 30/min, config 60/min per IP, in memory:** enough for a Power Hour (one call every few seconds), and in-memory as the spec allows. Each serverless instance counts separately; documented in code.
10. **Time budget 57s inside a 60s `maxDuration`, shared across the search call, any `pause_turn` continuations, the repair call and the email tighten call:** the SDK timeout for each call is "time remaining", so the whole route fails gracefully before Vercel's limit. Repair and tighten calls are skipped if under 8s / 6s remain.
11. **SDK `maxRetries: 0`:** the SDK's own retries could blow the time budget; Power Hour does its own single retry per prospect instead.
12. **Repair call uses the same model, with no tools:** guaranteed to exist on the user's key (a hard-coded cheaper model might not be available or might be renamed); it's still cheap because there's no web search and the prompt is short.
13. **The "tighten" call fixes both an over-long cold email and an over-long LinkedIn note in one go:** one cheap call instead of two; counts are always done in code (`countWords`, `countChars`).
14. **Banned phrases also catch obvious variants** ("delving", "reached out", "game changer", "synergies"): the spirit of the rule is the cliché, not the exact string. Edited scripts are re-scanned live in the UI.
15. **Facts sourced from the paste use `sourceUrl: "pasted-notes"`:** the spec says pasted text is primary ground truth, so these count as verified without a URL; any real URL must still match the search results or appear in the paste.
16. **URL matching normalises host case, `www.`, trailing slashes, fragments and tracking parameters:** models often add `www.` or `utm_` parameters to a genuine result; strict string equality would wrongly drop real sources.
17. **Hook source dates prefer the model's date, falling back to the search result's `page_age`;** hooks without a verified link are not marked stale (no date to judge).
18. **Phone and email are never sent to the model:** it doesn't need them to research, so they stay in the browser (data minimisation).
19. **Added "What you sell" (SDR) and "Fund or campaign" (Telethon), plus "Your first name", to Settings:** the spec has no such field, but SDR scripts can't name a product without it. Optional; the prompt uses `[your product]` if blank.
20. **Every lookup needs at least one anchor besides the name:** enforces "never search a bare name" before any money is spent.
21. **Demo Mode is Auto/On/Off.** Auto = on when there's no browser key and no server key. In Demo Mode a lookup for a name that isn't a fixture still shows a fixture, with a clear note that no research was done on that name: honest, and every feature still works.
22. **Demo URLs use the reserved `.example` domain and demo phone numbers use Ofcom's drama ranges** (07700 900xxx, 01632 960xxx, 020 7946 0xxx): they can never point at a real site or person.
23. **Debrief outcome → status: "Connected – Positive" → Booked; everything else → Called.** The status can still be changed by hand from the dossier header.
24. **Power Hour "Pause" lets the current prospect finish; "Cancel" aborts it and returns it to Queued.** Locking the app while a run is going pauses it and resumes on unlock; a refresh during a run resumes automatically.
25. **Power Hour in Telethon mode has one "University for all rows" field:** the requested CSV columns don't include university, and a telethon batch is almost always one institution.
26. **The `→` shortcut prefers the next prospect that's Ready**, falling back to simply the next one, so callers skip prospects still being researched.
27. **CSV export: every cell quoted, UTF-8 BOM, CRLF, and cells starting `= + - @` prefixed with `'`:** opens cleanly in Excel with £ signs intact, and blocks CSV formula injection.
28. **Storage is versioned (`{version, data}`) with a migration function, currently v2:** v0 (bare array) and v1 are upgraded on load; unit-tested.
29. **"Clear all data" keeps the API key and settings unless you tick a box:** clearing prospects is common; re-entering a key is annoying.
30. **History date filters use the browser's native date picker:** it shows DD/MM/YYYY automatically on a UK-locale browser (screenshots from the build sandbox show US order only because that browser was en-US).
31. **No GitHub repo was connected, so the project is a local git repository with milestone commits, zipped at the end.**


## v2: OSINT and contact waterfall (09/12/2026)

32. **Contact parsing is client-side and pure** (`lib/contacts.ts`): instant feedback under the paste box, no network, and easy to unit-test. The server reuses it only to redact contacts before research.
33. **UK numbers are normalised to E.164 (+44…)** for deduplication and `tel:` links, and shown in UK national format (07700 900123, 020 7946 0321). A bare 10-digit number starting with 7 is treated as a UK mobile that lost its leading 0 (common in CSV exports); other bare numbers without +, 00 or 0 are rejected to avoid false positives.
34. **Six confidence tiers, not four.** The brief's four (Consensus, Direct Mobile, Work Email, Switchboard / Generic) plus **Direct Line** (a landline labelled direct, or typed into the "Direct phone" field) and **Personal Email** (gmail, hotmail…: useful, but ranked below work email). Without these, a real DDI would be filed as a switchboard and a gmail address as a work email.
35. **A main line returned by two tools stays "Switchboard / Generic"**, and so does info@ / sales@ in several sources: agreement on a switchboard doesn't make it a direct line.
36. **Unlabelled pastes count separate blocks (blank lines or --- rules) as separate sources**, so pasting three extension outputs without headings still produces consensus.
37. **"Entered by you" counts as a source.** A number typed in from your CRM or alumni record that an extension also returns is genuine corroboration.
38. **Phones and emails are redacted from the paste before it goes to the model.** Research doesn't need them; it's data minimisation, and it saves tokens.
39. **MX check: DNS only, no SMTP probing.** SMTP "mailbox exists" checks are slow, often blocked, and can look like abuse to the receiving server. MX catches dead domains and typos, which is what a pre-call tool needs. A 3s timeout, a 10-minute per-domain cache, shared in-flight lookups, and reserved domains (.example, .test) are never looked up.
40. **The MX check also runs in Demo Mode:** it's free and needs no API key. Demo addresses use reserved .example domains and show "demo domain".
41. **Companies House runs before the model, not in parallel:** the facts then shape the hooks and tone, and their real URLs can be cited. It's capped at 6s or a fifth of the remaining budget, whichever is smaller. On any failure the research carries on without it, with a note.
42. **The company is guessed from "Role / company"** (the last segment after a comma, "at", "@", "|" or a dash). If there's no company, the API check is skipped, with a note; the card's "Check Companies House" form lets you look up any name by hand.
43. **Best-match rule:** an exact normalised name match (ignoring Ltd, Limited, PLC, &/and and punctuation) beats a prefix match, and an active company beats a dissolved one. Anything weaker than a prefix match counts as no match: better no card than the wrong company.
44. **Officer matching uses surname plus first forename or initial**, which handles the register's "SURNAME, Forenames" and PSCs' "Mr Forename Surname" formats.
45. **Privacy: DOB, nationality, residence and addresses are never read into the result.** Only the company's registered-office city is shown. A unit test checks that none of them leak.
46. **Telethon: the Companies House API runs only for senior alumni** (role contains Director, Head, Chief, VP, Founder… or they graduated 15+ years ago), and the card says "caller-only background". Telethon prompts never run podcast, GitHub or Companies House site searches. Most alumni are private individuals.
47. **The SIC code labels are a short built-in list** of about 30 common codes; anything else shows the bare code. The full list of about 730 would add a large table for little value.
48. **The model's own Companies House findings (no-key fallback) are verified like everything else:** the company block is dropped if its own link wasn't in the search results, and each signal is dropped if its link wasn't. Public-footprint items are links by nature, so unverified ones are dropped rather than downgraded.
49. **The search plan stays within `max_uses: 5`:** podcasts and video, own writing and code, 90-day catalysts, the Companies House site (only without a key), and one spare.
50. **Fictional Companies House links in the demo use `companies-house.example` and "FW" company numbers** (not a real register prefix), so they can never point at a real company.
