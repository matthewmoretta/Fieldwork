# Decisions

One line per judgement call made while building unattended, with the reason.

1. **Next.js 16.5.1, React 19.3, Tailwind 4.3, zod 4.6, @anthropic-ai/sdk 1.18, all pinned exactly:** latest stable on 08/12/2026; exact pins so a redeploy can't pull in surprises.
2. **TypeScript 5.9.3, not 7.x:** eslint-config-next 16.5.1 declares support for TypeScript below 6.1, and the 7.x line is the new native compiler; 5.9 is the safe, fully supported choice.
3. **Web search tool `web_search_20250305`:** checked in the SDK's type definitions and Anthropic's docs. The newer 20260209/20260318 versions add "dynamic filtering" through code execution, which can hide result blocks from us and would weaken the "every link must be in the real search results" check. The basic version works on every model.
4. **Fonts self-hosted through `next/font/local` (Fontsource OFL files), not `next/font/google`:** same next/font optimisation, no build-time call to Google (blocked in the build sandbox), and no third-party font request at runtime, which is nicer for GDPR.
5. *(Superseded in v3, see 51.)* **Production with no APP_PASSCODE still uses `demo1234`, with a loud red banner:** the spec's banner wording ("No passcode set, using demo1234") implies the fallback stays active, and a usable app with a warning beats a locked-out one. The banner is driven by an unauthenticated `/api/config` that returns only a boolean.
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


## v3: free-tier AI and search, B2B waterfall, Contact Overseer (09/12/2026)

51. **No passcode in the source code.** v3 requires "never hard-code a passcode", so the v1 `demo1234` fallback is removed. Unset in production means everything is locked (401 plus a red banner); unset in development means the check is off (with a yellow banner) so `npm run dev` still works. The tests use their own throwaway value in `vitest.config.mts`.
52. **Gemini and OpenAI-compatible calls use `fetch`, not new SDKs:** no extra dependencies, and the Anthropic SDK stays for Claude only.
53. **The Gemini default stays `gemini-2.5-flash`, as asked, plus a `gemini-flash-latest` preset.** Google now limits 2.5 models to accounts that used them before; the Test button says so, and the README tells new accounts to pick Flash (latest). Output budgets are generous because Gemini 2.5+ "thinks" inside them; thought parts are dropped.
54. **OpenAI-compatible JSON mode with a fallback:** Fieldwork asks for `response_format: json_object` and retries once without it if a free model rejects it. Parsing doesn't rely on JSON mode anyway.
55. **SSRF guard on the custom base URL:** https only; localhost, private ranges, link-local, metadata hosts and IPv6 literals are refused. A deliberately simple hostname check (no DNS resolution).
56. **Claude keeps its built-in web search**; the trio runs only for providers without one, as the brief says. Mixing both would double the cost and the time.
57. **Searches are routed, not sprayed.** Each query goes to at most two engines suited to it (Exa for podcasts and writing, Brave/Tavily for identity, catalysts and company pages), falling back to whichever is configured. That protects free quotas; deduplication and engine tags still show agreement.
58. **The search pool is capped at 24 results, with snippets trimmed and contacts redacted before the model sees them**, keeping prompts small for free-tier context limits.
59. **Phones and emails found in search snippets are kept (as `osintContacts`)** for the Overseer, since public web evidence is one of its four inputs, but they're never sent to the model.
60. **Apollo phones:** Apollo only releases phone reveals by webhook, minutes later; a 60-second serverless function can't receive that, so the adapter uses Apollo's synchronous data (work email, job history, company line) and asks for no reveals that cost credits without returning anything.
61. **Prospeo requests the mobile (`enrich_mobile: true`).** The brief asks for email and mobile enrichment; the 10-credit cost is stated in Settings. Masked (unrevealed) values are ignored.
62. **Database lookups are opt-in per dossier** ("Check databases") unless Auto-enrich is ticked, because they spend paid credits. Results are saved on the prospect, so re-opening it doesn't re-spend.
63. **Consensus counts independent providers, not channels.** Apollo's API and Apollo's extension are one vote; "Entered by you" (often from your CRM) is a vote.
64. **Mobiles carry no company.** A mobile follows the person between jobs, so a database's company label (often stale, like Lusha's in the demo) mustn't mark it as "previous employer". Only company lines, direct dials and emails are tied to an employer. Mixed signals count as "unknown", never "previous".
65. **Previous employers come from database job histories AND the pasted LinkedIn text** ("Role, Company (2019–2024)" patterns), so the override can work before any database is queried.
66. **Deterministic override first, AI second.** The rules handle the clear cases (previous-employer majority, undeliverable, do-not-call) with a fixed one-line reason. The AI cross-check runs only for genuine ties, under the remaining time budget, and failing it leaves the rule-based answer in place.
67. **The AI cross-check never sees contact details.** Candidates are masked ("UK mobile", "UK landline (area 0161)", "email at halden.co.uk (first.last)") and identified as P1/E1. The model can only return one of those ids; anything else is ignored.
68. **Do-not-call is honoured, not hidden.** Lusha's DNC flag shows as a "Do not call" status and ranks the number below every usable one, so the caller sees why.
69. **Status labels:** Direct Mobile, Direct Line, Switchboard and Do not call for phones; MX Verified, Catch-all (Hunter accept_all), Undeliverable, Unverified, Personal email and Generic inbox for emails. "MX Verified" means the domain receives mail (or the verifier said valid), not that the mailbox definitely exists.
70. **The bookmarklet hands off through the URL fragment**, which browsers never send to servers. Fieldwork moves it to sessionStorage on first load and removes it from the address bar and history with `history.replaceState`. React 19 blocks `javascript:` URLs in JSX, so the link's href is set on the DOM node after mount.
71. **The bookmarklet captures open shadow-DOM panels, same-origin frames, selected text and page text.** Cross-origin extension frames can't be read by any page (browser security), and the UI says so. Hand-offs land in SDR mode, the mode the collector is built for.
72. **Settings became collapsible sections** rather than more dialogs or a separate page: one place, no extra popups, nothing hidden that you need on day one (AI engine is open by default).
73. **Fixture database answers run through the real normalisers** in Demo Mode, so the demo exercises the same code as the live path.

74. **One env registry (`lib/server/env.ts`) for every server-side key**, used by every route: research, debrief, enrich-contact, test-key, test-service, companies-house, status and env-status. The rule is the same everywhere: a key typed in the browser wins, `process.env` fills any gap, field by field (so a browser-chosen provider can use an env-only key).
75. **Aliases** people commonly use in Vercel are accepted: `BRAVE_API_KEY`, `GOOGLE_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY` / `OPENROUTER_API_KEY` (each picking its own default base URL and model), and AI_PROVIDER values `google`, `groq`, `openrouter`, `claude`. The documented name wins if both are set.
76. **Values are cleaned** (wrapping quotes, spaces, CR/LF), because pasting into a dashboard often adds them and a key with a trailing newline fails with a confusing 401.
77. **Capability flags are booleans only**: no key, prefix or length ever reaches the browser. They live behind the passcode at `/api/env-status`, and are also folded into `/api/status` so the very first render after unlock knows them. Settings re-fetches on open, so a redeploy with new variables shows up without logging out.
78. **The client pre-flight is a convenience; the server is still the authority.** It blocks only when neither the browser nor the server has a key for the provider that will actually be used (the browser's choice, else the server's AI_PROVIDER, else automatic). If it lets a lookup through, the server's own check still runs and its "no key" message names the provider and both ways to fix it, including "redeploy".
79. **Gemini `AQ.*` keys** travel in the `x-goog-api-key` header like `AIza…` keys; nothing about the key format is validated or put in the URL, and both formats are redacted from error text.
80. **The server reports which Vercel environment it is (`VERCEL_ENV`)** in `/api/status` and `/api/env-status`, and the "No AI key found" banner names it. That isn't a secret, and it turns "set it in Vercel" into "set it for the Preview environment". Most failures with Vercel keys come down to scope or a missing redeploy, not the code.
81. **Gemini default is now `gemini-3.5-flash-lite`**, and the **Flash (latest)** preset points at it, as asked. Supersedes the default in entry 53.
82. **Each free-stack dossier call is capped at 45 seconds** (or less, if less of the route's 57-second budget is left), leaving time for the JSON repair or the SDR tightening pass. `maxDuration = 60` was already exported from every route.
83. **Gemini 3+ gets `thinkingLevel: "minimal"`** for dossiers, repairs, tightening and debriefs. Google rejects `minimal` on some models (3.1 Pro, 3.7 Flash), so a rejection retries once at `"low"` within the same time budget. Older models and aliases such as `gemini-flash-latest` get no thinking config.
84. **Gemini 3+ no longer gets an explicit temperature.** Google advises leaving it at 1.0 because lower values can make Gemini 3 loop until it hits the output limit, which looks exactly like a timeout. Older Gemini models and other providers keep 0.4.
85. **Search context is capped at ~12,000 characters** (`fitHits`), taking the best-ranked results (most engines first). Only results the model actually saw count as sources for URL verification. There is no on-screen note about dropped results, to avoid clutter.

## UI redesign (`feat/ui-redesign`)

86. **Fonts are self-hosted with `next/font/local`, not `next/font/google`.** The build machine can't reach Google Fonts, so a `next/font/google` build would fail before reaching Vercel. The files are the same OFL fonts (Plus Jakarta Sans from Fontsource, plus the existing Inter and JetBrains Mono), there's no runtime request to Google, and no package was added. Newsreader was removed.
87. **Dark is the default theme.** Without a saved choice the page starts dark (set before first paint), instead of following the system. The light/dark toggle and the `fieldwork.settings` storage key are unchanged.
88. **All restyling is done through tokens** (`app/globals.css`): `--radius-md` 14px (cards), `--radius-sm` 9px (buttons, inputs), `--radius-xs` pill (badges, segmented controls). There's a new `raised` surface for inputs and secondary buttons, a `scrim` for overlays, and a `ring` for the soft focus halo. The primary button is monochrome (white on dark, black on light); periwinkle `accent-text` marks verified and active states instead of the old green.
89. **Monospace only where characters matter:** phone numbers, emails, keyboard keys, the API-key fields and code in About. Dates, counts, labels and model names are Inter with tabular figures.
90. **Removed captions that restated their heading:** "call dossiers", "the 30-second brief", "strongest first", "what not to say", "live objection drawer", "10-second debrief", "edit in place, then copy", "verified · linked", "Dossier · blank", "No. 001", the drawer kickers, the empty-state step descriptions, the mode sub-labels (still in the tooltip), the A/B/C and 01–06 section numbers, and the Settings privacy subtitle (the same assurance is in About and the README). Help text attached to a control, the demo notices and the delete warning stay.
91. **No behaviour changed:** no API route, env logic, storage key, keyboard shortcut or bookmarklet parsing was touched. `SectionHead` still accepts `index` so call sites didn't need to change.

## Public access (`feat/public-access`)

92. **Public by default, with one owner sign-in.** Anyone with the link can use Fieldwork without a passcode; `APP_PASSCODE` becomes the owner sign-in. `PUBLIC_ACCESS=off` restores the passcode-only behaviour. API keys never reach a browser: that was already true, and this change doesn't affect it.
93. **What visitors can't do, and why.**
    - *Contact databases, MX/email checks, key and service tests:* they spend the owner's credits, and they find personal phone numbers and emails for whoever is typed in. On a public link that would be a free people-finder.
    - *Contact details found on the web:* public dossiers have them stripped for the same reason.
    - *The owner's Claude key:* it's paid. Visitors run on the free Gemini / Groq / OpenRouter keys, or their own.
    - *A custom AI base URL with the owner's key:* otherwise a visitor could send the owner's Groq/OpenRouter key to their own server. They can set a base URL only together with their own key.
94. **Limits.** Visitors get 5 lookups per 10 minutes and 20 a day per IP, plus a shared 150 a day on the server's keys (a visitor's own AI key isn't counted). All are env-tunable. They're in-memory per instance, so they're approximate on Vercel; they protect free-tier quotas and keep casual abuse out, they're not billing-grade.
95. **A wrong passcode is a failed sign-in (401, still slowed), never a silent downgrade to visitor,** so owner sign-in errors stay obvious and guessing is still rate-limited.

