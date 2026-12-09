# Fieldwork

Pre-call research dossiers for two kinds of caller:

- **Uni Telethon:** student callers ringing university alumni. Rapport first, then a gentle, honest gift ask.
- **B2B SDR:** sales development reps researching a buyer before a cold call, using recent, verifiable signals and permission-based openers.

Type in a name and a couple of clues (or paste a LinkedIn profile and the output of your contact-finder extensions), and Fieldwork gives you a one-page dossier: a ranked contact waterfall, an identity check, a 15-second snapshot, three ranked conversation hooks with sources, what not to say, ready-to-use scripts, four objection pivots for during the call, and a debrief box that turns rough notes into clean CRM notes and a follow-up.

It works straight away in **Demo Mode** with three fictional sample dossiers, so you can try every feature without an API key.

---

## 1. Run it on your own computer

You need [Node.js](https://nodejs.org) version 20.9 or newer (the "LTS" download is fine).

```bash
# 1. Install the packages (once)
npm install

# 2. Create your settings file
cp .env.example .env.local
#    Open .env.local and set APP_PASSCODE (and ANTHROPIC_API_KEY if you have one).

# 3. Start it
npm run dev
```

Open <http://localhost:3000>. If you haven't set `APP_PASSCODE` yet, you're the owner automatically **on your own computer only** (there's a yellow reminder bar).

**Public and owner access.** Online, anyone with the link can build dossiers and debriefs without a passcode. They use your server's free keys (Gemini, Groq / OpenRouter, Tavily, Exa, Brave, Companies House), never your Claude key, on tight limits: 5 lookups per 10 minutes and 20 a day per visitor, and 150 a day in total on your keys (visitors who paste their own AI key in Settings don't count against the total). Visitors can't use the contact databases, email checks or key tests, and their dossiers never include phone numbers or emails found on the web. Their history stays in their own browser. You sign in with **Owner sign-in** (your `APP_PASSCODE`) to get everything, with higher limits. Set `PUBLIC_ACCESS=off` to require the passcode for everything again.

No API key? That's fine: Demo Mode switches on automatically.

Other useful commands:

| Command | What it does |
| --- | --- |
| `npm test` | Runs the automated tests |
| `npm run lint` | Checks the code for common mistakes |
| `npm run typecheck` | Checks the TypeScript types |
| `npm run build` | Builds the production version (what Vercel runs) |

---

## 2. Put it online for free (GitHub + Vercel)

1. **Put the code on GitHub.** Create a new *private* repository at <https://github.com/new>, then in this folder:
   ```bash
   git remote add origin https://github.com/YOUR-NAME/fieldwork.git
   git push -u origin main
   ```
2. **Import it into Vercel.** Sign in at <https://vercel.com> with your GitHub account, click **Add New… → Project**, pick the `fieldwork` repository and click **Deploy**. Vercel recognises Next.js on its own; you don't need to change any build settings.
3. **Add your settings.** In Vercel, open the project, then **Settings → Environment Variables**, and add:

   | Name | Value | Needed? |
   | --- | --- | --- |
   | `APP_PASSCODE` | A passcode only you know, e.g. a few random words | **Yes**, for owner sign-in. Without it, visitors still get the public version but nobody can sign in as owner (and with `PUBLIC_ACCESS=off` Fieldwork stays locked). No passcode is written into the code. |
   | `PUBLIC_ACCESS` | `off` to require the passcode for everything | Optional. On by default. |
   | `PUBLIC_LOOKUPS_PER_10_MIN` / `PUBLIC_LOOKUPS_PER_DAY` / `PUBLIC_DAILY_LOOKUPS` | Numbers (defaults 5 / 20 / 150) | Optional. Visitor limits per IP, and the daily total on your keys. |
   | `AI_PROVIDER` | `gemini`, `openai` or `anthropic` | Optional. Without it, the first provider with a key is used. |
   | `GEMINI_API_KEY` / `GEMINI_MODEL` | Google AI Studio key / e.g. `gemini-3.5-flash-lite` | Optional (free; see §5). |
   | `OPENAI_COMPAT_BASE_URL` / `OPENAI_COMPAT_API_KEY` / `OPENAI_COMPAT_MODEL` | e.g. `https://api.groq.com/openai/v1`, your Groq key, `llama-3.3-70b-versatile` | Optional (free; see §5). |
   | `TAVILY_API_KEY`, `EXA_API_KEY`, `BRAVE_SEARCH_API_KEY` | Free search keys | Optional (see §5). |
   | `APOLLO_API_KEY`, `PROSPEO_API_KEY`, `HUNTER_API_KEY`, `LUSHA_API_KEY` | Your B2B database keys | Optional (see §5). |
   | `ANTHROPIC_API_KEY` | Your key from the Anthropic Console (starts `sk-ant-`) | Optional. You can paste a key in the app's Settings instead. |
   | `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Optional. This is already the default. |
   | `COMPANIES_HOUSE_API_KEY` | Your free Companies House REST key (see §6) | Optional. Without it, Fieldwork searches the Companies House website instead. |

4. **Redeploy** so the new settings take effect: **Deployments → ⋯ → Redeploy**.

Every time you push to GitHub, Vercel redeploys automatically.

> The free Vercel "Hobby" plan is meant for personal, non-commercial projects. If your team uses Fieldwork for paid work, Vercel's Pro plan is the right one.

---

## 3. Use your own .co.uk domain

1. Buy the domain from any registrar (for example 123 Reg, Namecheap or Cloudflare).
2. In Vercel: **Project → Settings → Domains → Add**, type `yourname.co.uk` and click **Add**. Add `www.yourname.co.uk` too if you like.
3. Vercel then shows you the exact DNS records to create. Usually that's:
   - an **A record** for `@` (the bare domain) pointing at the IP address Vercel shows, and
   - a **CNAME record** for `www` pointing at the address Vercel shows.
4. Create those records in your registrar's DNS settings. It can take from a few minutes to a few hours to start working. Vercel adds the HTTPS certificate automatically.

---

## 4. Option A: Claude (paid, simplest). Get an Anthropic API key and add £5 of credit

1. Go to <https://console.anthropic.com> and create an account.
2. Open **Billing** (sometimes shown under **Settings → Billing**), add a card, and buy credits. Anthropic bills in US dollars, so £5 buys roughly $6 at current exchange rates (your bank sets the exact rate and may add a fee).
3. Open **API Keys → Create Key**, give it a name like "Fieldwork", and copy it. You only see it once.
4. Either put it in Vercel as `ANTHROPIC_API_KEY`, or paste it into Fieldwork's **Settings** and click **Test key**. The test tells you plainly if the key is wrong, the account has no credit, or the model name is wrong.

Tip: in the Console you can set a monthly spend limit so you can never be surprised by a bill.

---

## 5. Option B: the £0 stack (free AI, free search, free databases)

Everything here has a free tier, and every key is optional: add as many as you like, either in **Settings** (saved in your browser) or as Vercel environment variables (see §2). Each one has its own **Test** button in Settings.

**1. Free AI: Google Gemini (recommended)**
1. Go to <https://aistudio.google.com>, sign in with a Google account and click **Get API key → Create API key**.
2. In Fieldwork: **Settings → AI engine → Gemini (free)**, paste the key, and press **Test AI key**.
3. The model defaults to `gemini-3.5-flash-lite` (the **Flash (latest)** button); there are also quick buttons for `gemini-2.5-flash` and `gemini-2.5-pro`. On Gemini 3 models Fieldwork asks for minimal thinking and caps search context at about 12,000 characters, so a full dossier fits comfortably inside Vercel's 60-second limit.

**Or: Groq or OpenRouter** (also free). Create a key at <https://console.groq.com> or <https://openrouter.ai/keys>, choose **Groq / OpenRouter** in Settings, press the **Groq** or **OpenRouter** button (it fills in the address and a free model), paste the key and test.

**2. Free web search** (free AI models can't search the web on their own, so Fieldwork does it for them):
- **Tavily**: <https://tavily.com> → sign up → copy the key (1,000 free searches a month).
- **Exa**: <https://exa.ai> → dashboard → API keys. Best for podcasts, Substack and speaker pages.
- **Brave Search**: <https://brave.com/search/api/> → choose the free plan → copy the subscription token. Good for UK company pages.

Add one, two or all three. They run at the same time, the results are merged and deduplicated, each result shows which engine found it, and every link in your dossier is checked against what actually came back. A dossier uses up to five searches per engine.

**3. Free UK company data**: the Companies House key, below.

**4. Contact databases** (only if you already have accounts; each has a free plan):
- **Apollo.io**: Settings → Integrations → API → create a key. Fieldwork gets the work email, job history and company line. Apollo only releases mobile numbers through a delayed webhook, so mobiles come from your extension paste or the other databases.
- **Prospeo**: <https://app.prospeo.io/api>. Email and mobile (a mobile reveal costs 10 credits).
- **Hunter.io**: Dashboard → API. Finds a work email, and its verifier spots catch-all domains.
- **Lusha**: <https://dashboard.lusha.com/enrich/api>. Email and phone, including do-not-call flags, which Fieldwork honours.

Database lookups spend credits, so they run only when you press **Check databases** on a dossier, unless you tick **Auto-enrich** in Settings.

**Keys in Vercel instead of the browser (recommended for a shared or deployed setup).** Every key above can be a Vercel environment variable instead (names in §2 and `.env.example`; `BRAVE_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` and `GOOGLE_API_KEY` also work). Leave Settings blank and Fieldwork uses them. Each service shows an **env fallback** badge, and its **Test** button checks the Vercel variable directly. The browser only learns *whether* a key is set, never the key itself. Two gotchas:
- **Redeploy after adding or changing a variable.** Vercel only gives variables to new deployments (Deployments → ⋯ → Redeploy). Then reopen Settings: it re-checks every time.
- **Scope it to the right environment.** A variable ticked only for Production won't reach a Preview deployment. The "No AI key found" banner names the environment that answered (Preview or Production), so you know which scope is missing.
- **One variable per row.** A bulk `.env` paste is rejected as a whole if any name already exists (for example `APP_PASSCODE`), so check the list afterwards: every name should appear with the environments you ticked.

**What the £0 stack costs:** nothing, within each provider's free limits. Free tiers have rate limits, so a 15-prospect Power Hour on Gemini's free tier may need a short pause if Google says the limit was hit.

---

## 6. Get a free UK Companies House API key (about 60 seconds)

The key adds the official UK company record to SDR dossiers (and senior alumni): status, incorporation date, industry codes, filing signals such as overdue accounts, new share allotments or new charges, and whether your prospect is a director, plus their other active directorships. It's free and doesn't need a card.

1. Go to <https://developer.company-information.service.gov.uk> and click **Sign in**. New users sign in with **GOV.UK One Login**: create one with your email address and phone number if you haven't got one.
2. Click **Create an application**. Give it any name and description (e.g. "Fieldwork") and choose the **Live** environment. Click **Create**.
3. Open the application and click **Create new key**. Give the key a name, choose **REST** as the type, and click **Create**.
4. Copy the key. Paste it into Fieldwork's **Settings → Companies House API key**, or add it to Vercel as `COMPANIES_HOUSE_API_KEY` (then redeploy).

Limits: 600 requests every 5 minutes. A dossier uses about seven, so even a 15-prospect Power Hour is comfortably inside that. Companies House lets you restrict a key to your domain in the Developer Hub; it's worth doing once you've deployed.

No key? Fieldwork still checks UK companies by asking the research to run a `site:find-and-update.company-information.service.gov.uk` search, and only shows what it can link to.

---

## 7. Roughly what each dossier costs

Prices at the time of writing (check <https://www.anthropic.com/pricing>):

- Claude Sonnet 5.5: **$2 per million input tokens**, **$10 per million output tokens**.
- Web search: **$10 per 1,000 searches** (1p-ish per search). Failed searches aren't charged.

A typical dossier:

| Part | Typical amount | Approx. cost |
| --- | --- | --- |
| Input (your details, instructions, and the web pages the searches bring back) | 15,000–30,000 tokens | $0.03–$0.06 |
| Output (the dossier itself) | 1,500–2,500 tokens | $0.015–$0.025 |
| Web searches | SDR: 3–5. Telethon: 1–3 | $0.01–$0.05 |
| **Total** | | **about $0.06–$0.13, i.e. 5p–10p** |

With a Companies House key, the company check comes from the free API and saves one web search. Without one, one of the (up to) five searches is used for it. The MX check is free.

So **£5 covers roughly 50–90 dossiers**: towards the top of that range for telethon calls (fewer searches) and the bottom for SDR research. A Power Hour of 15 SDR prospects costs around £1–£1.50. The debrief "Format Notes" button costs a fraction of a penny each time, and Demo Mode is free.

---

## 8. How to use it

1. **Pick a mode** at the top: Uni Telethon or B2B SDR.
2. **Single prospect:** fill in the name plus at least one anchor (role/company, university, LinkedIn or a clue). Pasting a LinkedIn profile or CRM record gives the best results. Press **Build dossier** (or ⌘/Ctrl + Enter).
   - **Send to Fieldwork (SDR mode):** click **Get Extension Collector** under the paste box and drag the **Send to Fieldwork** button to your bookmarks bar. On a LinkedIn profile with your Apollo, Lusha or Kaspr panels open, click the bookmark: Fieldwork opens with the page and panel text already pasted, plus the name and LinkedIn URL. The text travels in the link's # fragment (never sent to any server) and is wiped from your history. Browsers don't let any page read inside some extensions' protected frames, so if a panel is missing, select its text before clicking (selected text is always captured).
   - **Contact waterfall and Overseer:** paste the output of Apollo, Lusha, Kaspr (or any contact-finder) into the same box, all at once. Under the box you'll see "Found 3 phones, 3 emails from Apollo, Lusha, Kaspr". On the dossier they're merged, deduplicated and ranked: **Consensus (2+ sources)** first, then **Direct Mobile**, **Direct Line**, **Work Email**, **Personal Email** and **Switchboard / Generic**. Every email domain gets a free MX check, so you'll be warned about typos like gmial.com or dead domains. Press **Check databases** to add Apollo, Prospeo, Hunter and Lusha. The **Overseer** then explains its choice of phone and email in one line, and shows an **Evidence Override** badge when it trusts a single source with concrete evidence (for example, it matches the current employer's domain) over a majority tied to an old job. Phone numbers and emails are never sent to the AI; for a tie-break it sees only masked descriptions ("UK mobile", "email at halden.co.uk").
3. **Power Hour:** paste up to 15 prospects (a spreadsheet copy, a CSV, one per line, or a Salesforce, HubSpot or Raiser's Edge export), check the preview table, then **Queue & run**. You can pause, cancel, or refresh the page: it picks up where it left off. If any fail, **Retry failed** runs just those again.
4. **Before the call:** read the snapshot, hooks, the **Corporate & OSINT footprint** card (Companies House facts, filing signals, podcasts, their own writing and code, and recent company news, every item linked) and the landmines. Edit any script in place and copy it. Set your first name in Settings and it's filled into every script for you. The bar at the top of each dossier stays put, so **Scripts** and **Next prospect** are always one click away.
5. **During the call:** press **1–4** to open the right objection pivot instantly.
6. **After the call:** choose the outcome, type rough notes, press **Format Notes**, then **Save & next prospect →**. The prospect's status updates and the next one opens.
7. **History** lets you search, filter, export to Markdown or Excel-friendly CSV, and delete.

Press **?** at any time to see the keyboard shortcuts.

---

## 9. Using this responsibly

This is a short, plain-English summary, not legal advice. If you're doing this for an employer or a university, follow their data-protection policy first.

- **UK GDPR.** Prospect details are personal data. Only research people you have a genuine reason to call, keep it to professional information, and delete what you no longer need (History → Delete, or **Clear all data**). People can ask what you hold about them and object to being contacted; respect that straight away.
- **PECR** (the UK's rules on electronic marketing). Cold *emails* to individuals, including sole traders and some partnerships, generally need their prior consent; emails to people at limited companies are allowed if they're relevant to their job and always include a simple way to opt out. Marketing calls must identify who you are and stop if asked.
- **TPS and CTPS.** Before any marketing call, check the number against the Telephone Preference Service (personal numbers) or the Corporate TPS (business numbers). Don't call registered numbers unless that person has specifically told you they're happy to hear from you. Most CRMs and calling platforms screen for this; if yours doesn't, ask whoever owns the data.
- **Fundraising.** Telethon calls must follow the Fundraising Regulator's Code of Fundraising Practice: be honest, never pressure anyone, and take a "no", or any sign of hardship or vulnerability, as the end of the ask.
- **B2B databases.** Their data is personal data. Only look up people you have a legitimate reason to contact, keep what you need, and respect do-not-call flags. Fieldwork ranks flagged numbers last and labels them.
- **Contact data from extensions.** Apollo, Lusha, Kaspr and similar tools each have their own terms on how their data may be used and stored. Fieldwork only merges what you paste, keeps it in your browser, and never sends it to the AI. Check numbers against the TPS/CTPS before dialling, as above.
- **Companies House data** is public-register information, but still personal data when it's about a named director. Fieldwork keeps only their role, dates and other directorships: never their date of birth, nationality or address. In Telethon mode it's caller-only background, so never mention it on the call.
- **Keep data off shared computers.** Fieldwork stores everything only in your browser. Don't use it on a shared or public computer, use the **Lock** button when you step away, and use **Clear all data** when you've finished a campaign. Don't save your API key in Settings on a machine other people use.

---

## Where things are

```
app/                 Pages, styles, fonts and the API routes
  api/research       The research engine (Claude + web search)
  api/debrief        Post-call note polishing
  api/test-key       The "Test key" button
  api/status         Passcode check for the lock screen
  api/config         Says whether the passcode is the insecure default
  api/verify-contact Email domain MX check (free, DNS only)
  api/companies-house  Stand-alone Companies House lookup
components/          The user interface
lib/contacts.ts      Contact waterfall: extract, normalise, deduplicate, rank
lib/research         Prompts, response parsing and the safety checks
lib/server           Passcode, rate limiting, Anthropic calls, MX check, Companies House client
lib/client           Browser storage, the Power Hour runner
lib/fixtures         The three fictional demo dossiers
tests/               Automated tests, with recorded sample API responses
```

Fonts (Plus Jakarta Sans, Inter and JetBrains Mono) are self-hosted under the SIL Open Font Licence; see `app/fonts/OFL-LICENSE.txt`.
