# Fieldwork

Pre-call research dossiers for two kinds of caller:

- **Uni Telethon:** student callers ringing university alumni. Rapport first, then a gentle, honest gift ask.
- **B2B SDR:** sales development reps researching a buyer before a cold call, using recent, verifiable signals and permission-based openers.

Type in a name and a couple of clues (or paste a LinkedIn profile), and Fieldwork gives you a one-page dossier: an identity check, a 15-second snapshot, three ranked conversation hooks with sources, what not to say, ready-to-use scripts, four objection pivots for during the call, and a debrief box that turns rough notes into clean CRM notes and a follow-up.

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

Open <http://localhost:3000> and enter your passcode. If you didn't set one, it's `demo1234`.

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
   | `APP_PASSCODE` | A passcode only you know, e.g. a few random words | **Yes.** Without it the app uses `demo1234` and shows a red warning banner. |
   | `ANTHROPIC_API_KEY` | Your key from the Anthropic Console (starts `sk-ant-`) | Optional. You can paste a key in the app's Settings instead. |
   | `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Optional. This is already the default. |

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

## 4. Get an Anthropic API key and add £5 of credit

1. Go to <https://console.anthropic.com> and create an account.
2. Open **Billing** (sometimes shown under **Settings → Billing**), add a card, and buy credits. Anthropic bills in US dollars, so £5 buys roughly $6 at current exchange rates (your bank sets the exact rate and may add a fee).
3. Open **API Keys → Create Key**, give it a name like "Fieldwork", and copy it. You only see it once.
4. Either put it in Vercel as `ANTHROPIC_API_KEY`, or paste it into Fieldwork's **Settings** and click **Test key**. The test tells you plainly if the key is wrong, the account has no credit, or the model name is wrong.

Tip: in the Console you can set a monthly spend limit so you can never be surprised by a bill.

---

## 5. Roughly what each dossier costs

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

So **£5 covers roughly 50–90 dossiers**: towards the top of that range for telethon calls (fewer searches) and the bottom for SDR research. A Power Hour of 15 SDR prospects costs around £1–£1.50. The debrief "Format Notes" button costs a fraction of a penny each time, and Demo Mode is free.

---

## 6. How to use it

1. **Pick a mode** at the top: Uni Telethon or B2B SDR.
2. **Single prospect:** fill in the name plus at least one anchor (role/company, university, LinkedIn or a clue). Pasting a LinkedIn profile or CRM record gives the best results. Press **Build dossier** (or ⌘/Ctrl + Enter).
3. **Power Hour:** paste up to 15 prospects (a spreadsheet copy, a CSV, one per line, or a Salesforce, HubSpot or Raiser's Edge export), check the preview table, then **Queue & run**. You can pause, cancel, or refresh the page: it picks up where it left off. If any fail, **Retry failed** runs just those again.
4. **Before the call:** read the snapshot, hooks and landmines. Edit any script in place and copy it. Set your first name in Settings and it's filled into every script for you. The bar at the top of each dossier stays put, so **Scripts** and **Next prospect** are always one click away.
5. **During the call:** press **1–4** to open the right objection pivot instantly.
6. **After the call:** choose the outcome, type rough notes, press **Format Notes**, then **Save & next prospect →**. The prospect's status updates and the next one opens.
7. **History** lets you search, filter, export to Markdown or Excel-friendly CSV, and delete.

Press **?** at any time to see the keyboard shortcuts.

---

## 7. Using this responsibly

This is a short, plain-English summary, not legal advice. If you're doing this for an employer or a university, follow their data-protection policy first.

- **UK GDPR.** Prospect details are personal data. Only research people you have a genuine reason to call, keep it to professional information, and delete what you no longer need (History → Delete, or **Clear all data**). People can ask what you hold about them and object to being contacted; respect that straight away.
- **PECR** (the UK's rules on electronic marketing). Cold *emails* to individuals, including sole traders and some partnerships, generally need their prior consent; emails to people at limited companies are allowed if they're relevant to their job and always include a simple way to opt out. Marketing calls must identify who you are and stop if asked.
- **TPS and CTPS.** Before any marketing call, check the number against the Telephone Preference Service (personal numbers) or the Corporate TPS (business numbers). Don't call registered numbers unless that person has specifically told you they're happy to hear from you. Most CRMs and calling platforms screen for this; if yours doesn't, ask whoever owns the data.
- **Fundraising.** Telethon calls must follow the Fundraising Regulator's Code of Fundraising Practice: be honest, never pressure anyone, and take a "no", or any sign of hardship or vulnerability, as the end of the ask.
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
components/          The user interface
lib/research         Prompts, response parsing and the safety checks
lib/server           Passcode, rate limiting, Anthropic calls
lib/client           Browser storage, the Power Hour runner
lib/fixtures         The three fictional demo dossiers
tests/               Automated tests, with recorded sample API responses
```

Fonts (Newsreader, Inter and JetBrains Mono) are self-hosted under the SIL Open Font Licence; see `app/fonts/OFL-LICENSE.txt`.
