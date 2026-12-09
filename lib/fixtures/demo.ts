import type { CallerContext, Dossier, Mode, ProspectInput } from "@/lib/schema";
import { scanDossierText } from "@/lib/research/build";

/**
 * Demo Mode fixtures. Every person, company, university and URL here is
 * fictional. Links use the reserved ".example" domain so they can never
 * point at a real site.
 */

type Fixture = { id: string; input: ProspectInput; context: CallerContext; dossier: Dossier };

const meta = (mode: Mode, sources: { url: string; title: string; pageAge: string | null }[], extra: Partial<Dossier["meta"]> = {}): Dossier["meta"] => ({
  mode,
  generatedAt: "2026-12-01T18:30:00.000Z",
  model: "demo-fixture",
  demo: true,
  sources,
  searchCount: sources.length ? Math.min(5, sources.length) : 0,
  bannedPhrases: [],
  truncatedInput: null,
  downgradedFacts: 0,
  strippedHookLinks: 0,
  repaired: false,
  emailRegenerated: false,
  notes: [],
  engines: [],
  ...extra,
});

/* ----------------------------------------------------------------------- */
/* 1. Telethon: a 2023 graduate                                             */
/* ----------------------------------------------------------------------- */

const isla: Fixture = {
  id: "demo-isla-brennan",
  context: { callerName: "Sam", offering: "The Ashworth Fund: hardship bursaries and student mental-health support" },
  input: {
    mode: "telethon",
    fullName: "Isla Brennan",
    roleCompany: "Graduate Sustainability Analyst, Larchmere Consulting",
    university: "University of Ashworth",
    gradYear: "2023",
    subject: "BSc Geography",
    linkedinUrl: "",
    phone: "07700 900461",
    email: "isla.brennan@mail.example",
    clue: "Lives in Bristol; was in the Hillwalking Society",
    pastedNotes:
      "Alumni record: BSc Geography (2:1), graduated July 2023. Halls: Kestrel Court. Societies: Hillwalking Society (social secretary 2022–23). Dissertation: flood resilience in the Severn catchment. No previous gifts. Opted in to telephone contact 09/2025.",
  },
  dossier: {
    mode: "telethon",
    name: "Isla Brennan",
    currentRole: "Graduate Sustainability Analyst",
    company: "Larchmere Consulting",
    careerStage: "Recent graduate (2 years out)",
    identityConfidence: "High",
    identityReason: "Alumni record, pasted notes and the Larchmere graduate-scheme page all match: Geography, class of 2023, Bristol office.",
    snapshot:
      "Isla graduated in Geography in 2023 and is now on Larchmere Consulting's graduate scheme in Bristol, working on climate-risk reporting. She was social secretary of the Hillwalking Society and wrote her dissertation on flood resilience. First-time donor prospect: keep it light, peer-to-peer, and small.",
    hooks: [
      {
        rank: 1,
        type: "Human Hook",
        headline: "Hillwalking Society social secretary",
        detail: "From her alumni record. The society has just run its first fully funded beginners' trip to Snowdonia, which is a natural, non-creepy thing for a current student to mention.",
        sourceUrl: null,
        sourceTitle: "Alumni record (supplied)",
        sourceDate: null,
        sourceVerified: false,
        stale: false,
      },
      {
        rank: 2,
        type: "Human Hook",
        headline: "Dissertation on flood resilience",
        detail: "Her Geography dissertation looked at the Severn catchment. Asking what drew her to it is an easy way in, and it links to what she does now.",
        sourceUrl: null,
        sourceTitle: "Alumni record (supplied)",
        sourceDate: null,
        sourceVerified: false,
        stale: false,
      },
      {
        rank: 3,
        type: "Business Trigger",
        headline: "Larchmere's graduate scheme expanded its climate-risk team",
        detail: "Larchmere announced eight new graduate analyst roles in its Bristol climate-risk practice. Only mention her career in general terms (\"what are you up to now?\"); let her tell you.",
        sourceUrl: "https://larchmere-consulting.example/news/graduate-climate-risk-2026",
        sourceTitle: "Larchmere expands climate-risk graduate intake",
        sourceDate: "2026-03-12",
        sourceVerified: true,
        stale: false,
      },
    ],
    verifiedFacts: [
      { fact: "Graduated BSc Geography (2:1) from the University of Ashworth in July 2023.", sourceUrl: "pasted-notes", sourceDate: null },
      { fact: "Was social secretary of the Hillwalking Society, 2022–23.", sourceUrl: "pasted-notes", sourceDate: null },
      { fact: "Larchmere Consulting runs a graduate climate-risk practice from its Bristol office.", sourceUrl: "https://larchmere-consulting.example/news/graduate-climate-risk-2026", sourceDate: "2026-03-12" },
    ],
    inferences: [
      { inference: "Likely on a graduate salary and possibly still repaying student loans.", basis: "Two years out, graduate-scheme role. A small monthly gift is the right pitch." },
      { inference: "May respond well to the student-support side of the fund rather than buildings or research.", basis: "Recent graduate; peer relevance." },
    ],
    landmines: {
      sensitivities: [
        "Don't mention her employer by name unless she brings it up: it would reveal you've looked her up.",
        "Avoid anything that sounds like a big ask: she's a first-time donor on a graduate salary.",
      ],
      toneAdvice: "Peer-to-peer and relaxed. You're only a couple of years apart, so swap campus news, laugh about halls, and don't over-formalise. Short questions, then listen.",
      askSuggestion: "£5–£10 a month by direct debit, or a one-off £25. Suggestion for the caller only, not to be read out.",
    },
    scripts: {
      opener:
        "Hi, is that Isla? … Hi Isla, it's [Caller name], I'm a second-year at the University of Ashworth. Have you got five minutes for a quick chat? … Brilliant. We're ringing recent grads to share what's going on at uni and hear how you're getting on. Your record says you did Geography: same building as half my mates!",
      rapportQuestions: [
        "You were social sec for the Hillwalking Society, weren't you? What was the best trip you organised?",
        "What did you end up doing after Geography? Has the flood-resilience side stuck with you at all?",
      ],
      transitionToAsk:
        "That's brilliant. The reason we're calling recent grads specifically is the Ashworth Fund: it pays for hardship bursaries and the student wellbeing service, which a lot of my friends have leaned on this year. Lots of people your year are starting small, even a few pounds a month. Would you be open to hearing how that works? …",
    },
    objections: [
      {
        label: "I already give elsewhere",
        pivot: "That's great to hear, and honestly it's lovely that you give at all. If you ever wanted to add something small for students here, even £3 a month helps the hardship fund, but no worries at all if not.",
      },
      {
        label: "Things are tight right now",
        pivot: "Completely understand, and thank you for being honest with me. That's absolutely fine. Would you like us to keep you posted about alumni events instead, with no ask attached? …",
      },
      {
        label: "Didn't enjoy my time at uni",
        pivot: "I'm really sorry to hear that, and thank you for telling me. If you're willing, I'd love to pass on what would have made it better. It genuinely goes back to the student experience team.",
      },
      {
        label: "Send something in the post",
        pivot: "Of course, I'll make sure you get the information. Is email or post better for you, and is it alright if someone checks in once you've had a look?",
      },
    ],
    footprint: [],
    corporate: null,
    osintContacts: [],
    meta: meta("telethon", [
      { url: "https://larchmere-consulting.example/news/graduate-climate-risk-2026", title: "Larchmere expands climate-risk graduate intake", pageAge: "March 12, 2026" },
      { url: "https://ashworth-su.example/societies/hillwalking/snowdonia-2026", title: "Hillwalking Society: first funded beginners' trip", pageAge: "October 4, 2026" },
    ]),
  },
};

/* ----------------------------------------------------------------------- */
/* 2. Telethon: a 2004 alumnus, now a Finance Director                      */
/* ----------------------------------------------------------------------- */

const marcus: Fixture = {
  id: "demo-marcus-penhallow",
  context: { callerName: "Sam", offering: "The Ashworth Fund: hardship bursaries and student mental-health support" },
  input: {
    mode: "telethon",
    fullName: "Marcus Penhallow",
    roleCompany: "Finance Director, Corve & Tamar Foods",
    university: "University of Ashworth",
    gradYear: "2004",
    subject: "BA Economics",
    linkedinUrl: "",
    phone: "01632 960718",
    email: "m.penhallow@mail.example",
    clue: "Played in the university orchestra (cello)",
    pastedNotes:
      "Alumni record: BA Economics, graduated 2004. Hall: Rowan House. Societies: University Symphony Orchestra (cello), Economics Society. Gave £20 one-off in 2015 telethon. Last contacted 11/2023: no answer. Business address on file: Corve & Tamar Foods, Shrewsbury.\nHome phone on record: 01632 960718\nBusiness main line: 01632 960000\nEmail on record: m.penhallow@mail.example",
  },
  dossier: {
    mode: "telethon",
    name: "Marcus Penhallow",
    currentRole: "Finance Director",
    company: "Corve & Tamar Foods",
    careerStage: "Senior finance leader (20+ years)",
    identityConfidence: "Medium",
    identityReason: "Alumni record matches the Corve & Tamar Foods leadership page (Economics, Ashworth), but there's no photo or second public source to confirm it's the same Marcus.",
    snapshot:
      "Marcus read Economics at Ashworth (2004) and is now Finance Director of Corve & Tamar Foods, a Shropshire food manufacturer. He gave £20 in 2015 but hasn't picked up since 2023. He played cello in the University Symphony Orchestra: that's your warmest way in.",
    hooks: [
      {
        rank: 1,
        type: "Human Hook",
        headline: "Cellist in the University Symphony Orchestra",
        detail: "From his alumni record. The orchestra has just played its 75th-anniversary concert in the Great Hall; a perfect, record-based opener.",
        sourceUrl: "https://ashworth.example/news/symphony-orchestra-75th",
        sourceTitle: "Symphony Orchestra marks 75 years with Great Hall concert",
        sourceDate: "2026-11-15",
        sourceVerified: true,
        stale: false,
      },
      {
        rank: 2,
        type: "Human Hook",
        headline: "Economics, class of 2004",
        detail: "Ask what the department was like then; it has since moved into the new Business School building, which most alumni of that era have opinions about.",
        sourceUrl: null,
        sourceTitle: "Alumni record (supplied)",
        sourceDate: null,
        sourceVerified: false,
        stale: false,
      },
      {
        rank: 3,
        type: "Business Trigger",
        headline: "Corve & Tamar Foods named a regional employer of the year",
        detail: "Public, positive company news. Only use it if he talks about work first, and keep it to a light compliment.",
        sourceUrl: "https://shropshire-business-awards.example/2025-winners",
        sourceTitle: "Shropshire Business Awards 2025: the winners",
        sourceDate: "2025-06-20",
        sourceVerified: true,
        stale: true,
      },
    ],
    verifiedFacts: [
      { fact: "Graduated BA Economics, University of Ashworth, 2004.", sourceUrl: "pasted-notes", sourceDate: null },
      { fact: "Listed as Finance Director on the Corve & Tamar Foods leadership page.", sourceUrl: "https://corve-tamar.example/about/leadership", sourceDate: null },
      { fact: "Corve & Tamar Foods closed its Telford packing site in 2026, consolidating to Shrewsbury.", sourceUrl: "https://midlands-food-news.example/corve-tamar-telford-consolidation", sourceDate: "2026-04-09" },
    ],
    inferences: [
      { inference: "Capacity for a mid-level gift (hundreds of pounds a year).", basis: "Senior finance role, 20+ years into career; previous small gift shows some affinity." },
      { inference: "Likely to appreciate a clear, specific case for support rather than an emotional appeal.", basis: "Finance background." },
    ],
    landmines: {
      sensitivities: [
        "His company closed its Telford site this year with job losses. Don't mention it; if he raises work, keep to neutral ground.",
        "He didn't answer in 2023. Don't say \"we've been trying to reach you\".",
        "Don't mention his title or company first: it would show you've looked him up.",
      ],
      toneAdvice: "Measured, polite and genuinely curious. He's twenty years older than you: let him tell the stories, don't over-familiarise, and be clear and concise when you get to the ask.",
      askSuggestion: "£25–£40 a month, or a one-off £250–£500. Suggestion for the caller only, not to be read out. If he hesitates, step down to £15 a month or a one-off gift.",
    },
    scripts: {
      opener:
        "Good evening, is that Marcus? … Hello Marcus, my name's [Caller name], I'm a current student at the University of Ashworth. Is now a good time for a few minutes? … Thank you. I'm calling Economics alumni with some news from campus, and your record says you played cello in the Symphony Orchestra. They've just done their 75th-anniversary concert.",
      rapportQuestions: [
        "What was the orchestra like in your day? Did you ever play in the Great Hall?",
        "How did Economics at Ashworth shape where you ended up? I'm always curious what people did with it.",
      ],
      transitionToAsk:
        "It's been great hearing that. Part of why I'm calling is the Ashworth Fund, which supports hardship bursaries and student wellbeing. Demand's gone up a lot this year. Alumni from your year have been really generous, and I wondered if you'd consider supporting it too? …",
    },
    objections: [
      {
        label: "I already give elsewhere",
        pivot: "That's really generous of you, and it's good to hear. If Ashworth ever had a place alongside those, even a modest annual gift would go straight to bursaries, but I completely respect where you've chosen to give.",
      },
      {
        label: "Things are tight right now",
        pivot: "Thank you for being so open, and please don't worry at all. I completely understand. I'll make a note not to ask this year, and we'd still love to see you at an alumni concert if that appeals.",
      },
      {
        label: "Didn't enjoy my time at uni",
        pivot: "I'm sorry to hear that, and I appreciate you saying so. Is there anything about it you'd want current students to be spared? I'd be glad to pass it on.",
      },
      {
        label: "Send something in the post",
        pivot: "Of course: I'll arrange for the Fund's annual report to go to you. Would it be alright if a colleague followed up in a few weeks once you've had a look?",
      },
    ],
    footprint: [],
    corporate: {
      source: "web-search",
      company: {
        name: "Corve & Tamar Foods Ltd",
        number: "FW031187",
        status: "Active",
        incorporatedOn: "1987-05-19",
        city: "Shrewsbury",
        sic: [{ code: "10890", label: "Manufacture of other food products" }],
        url: "https://companies-house.example/company/FW031187",
      },
      officer: {
        name: "Marcus Penhallow",
        role: "Director",
        appointedOn: "2019-09-01",
        isPsc: false,
        otherActive: [],
        url: "https://companies-house.example/company/FW031187/officers",
      },
      signals: [
        {
          label: "New charge registered",
          detail: "A secured facility from Marches Commercial Bank, around the time of the Telford consolidation.",
          date: "2026-02-12",
          tone: "neutral",
          url: "https://companies-house.example/company/FW031187/charges",
        },
      ],
      notes: ["From Companies House pages found by web search (no API key set). Add a free key in Settings for fuller, faster data."],
      retrievedAt: "2026-12-01T18:30:00.000Z",
    },
    osintContacts: [],
    meta: meta("telethon", [
      { url: "https://companies-house.example/company/FW031187", title: "CORVE & TAMAR FOODS LTD overview - Find and update company information", pageAge: null },
      { url: "https://companies-house.example/company/FW031187/officers", title: "CORVE & TAMAR FOODS LTD people", pageAge: null },
      { url: "https://companies-house.example/company/FW031187/charges", title: "CORVE & TAMAR FOODS LTD charges", pageAge: "February 12, 2026" },
      { url: "https://ashworth.example/news/symphony-orchestra-75th", title: "Symphony Orchestra marks 75 years with Great Hall concert", pageAge: "November 15, 2026" },
      { url: "https://corve-tamar.example/about/leadership", title: "Leadership | Corve & Tamar Foods", pageAge: null },
      { url: "https://midlands-food-news.example/corve-tamar-telford-consolidation", title: "Corve & Tamar to consolidate Telford packing into Shrewsbury", pageAge: "April 9, 2026" },
      { url: "https://shropshire-business-awards.example/2025-winners", title: "Shropshire Business Awards 2025: the winners", pageAge: "June 20, 2025" },
    ]),
  },
};

/* ----------------------------------------------------------------------- */
/* 3. SDR: VP of Engineering at a UK SaaS company                           */
/* ----------------------------------------------------------------------- */

const priya: Fixture = {
  id: "demo-priya-natarajan-hale",
  context: { callerName: "Alex", offering: "Tideline: an on-call and incident-review platform that cuts alert noise and automates post-mortems" },
  input: {
    mode: "sdr",
    fullName: "Priya Natarajan-Hale",
    roleCompany: "VP Engineering, Halden Analytics",
    university: "",
    gradYear: "",
    subject: "",
    linkedinUrl: "https://linkedin.example/in/priya-natarajan-hale",
    phone: "020 7946 0321",
    email: "priya@halden-analytics.example",
    clue: "Previously at Fernbrook Payments; based in Manchester",
    pastedNotes:
      "Priya Natarajan-Hale · VP Engineering at Halden Analytics · Manchester. Experience: VP Engineering, Halden Analytics (Jan 2025–present). Head of Platform, Fernbrook Payments (2019–2024). Senior SRE, Fernbrook Payments (2016–2019). About: Building calm, reliable platforms. Talks about on-call health and blameless post-mortems. Featured: 'On-call without burnout' talk, NorthDevOps 2026 https://northdevops.example/2026/talks/on-call-without-burnout\n\n--- Apollo ---\nPriya Natarajan-Hale · VP Engineering · Halden Analytics\nWork email: priya.nh@fernbrook-payments.example\nMobile: +44 7700 900123\nCompany phone: +44 161 496 0000\n\n--- Lusha ---\nDirect: 07700 900123\npriya.nh@fernbrook-payments.example\n\n--- Kaspr ---\nPhone: 020 7946 0321 (direct)\np.natarajanhale@gmail.com\ninfo@halden-analytics.example",
  },
  dossier: {
    mode: "sdr",
    name: "Priya Natarajan-Hale",
    currentRole: "VP Engineering",
    company: "Halden Analytics",
    careerStage: "Senior engineering leader",
    identityConfidence: "High",
    identityReason: "Pasted LinkedIn text, the NorthDevOps speaker page and Halden's Series B announcement all name her as VP Engineering, Manchester, ex-Fernbrook.",
    snapshot:
      "Priya runs engineering at Halden Analytics, a Manchester retail-analytics SaaS that raised a £28m Series B in September and is hiring 15 engineers. She's an ex-SRE who speaks publicly about on-call health and blameless post-mortems. Lead with scaling on-call through the hiring wave, not features.",
    hooks: [
      {
        rank: 1,
        type: "Business Trigger",
        headline: "£28m Series B and 15 engineering hires",
        detail: "Halden's September raise is earmarked for platform scale-up and EU expansion. Doubling the on-call rota with new joiners is exactly when alert noise and inconsistent incident reviews start to hurt.",
        sourceUrl: "https://halden-analytics.example/blog/series-b",
        sourceTitle: "Halden Analytics raises £28m Series B",
        sourceDate: "2026-09-17",
        sourceVerified: true,
        stale: false,
      },
      {
        rank: 2,
        type: "Human Hook",
        headline: "Her NorthDevOps talk: 'On-call without burnout'",
        detail: "She argued that pager load is a leadership metric. Quote her own framing back to her; it shows you listened rather than scraped.",
        sourceUrl: "https://northdevops.example/2026/talks/on-call-without-burnout",
        sourceTitle: "On-call without burnout | NorthDevOps 2026",
        sourceDate: "2026-05-21",
        sourceVerified: true,
        stale: false,
      },
      {
        rank: 3,
        type: "Business Trigger",
        headline: "Hiring a Staff SRE for 'incident process maturity'",
        detail: "Their open Staff SRE role lists 'post-incident review process' as a first-90-days goal: a live, stated need.",
        sourceUrl: "https://halden-analytics.example/careers/staff-sre",
        sourceTitle: "Staff Site Reliability Engineer | Halden Analytics",
        sourceDate: "2026-11-02",
        sourceVerified: true,
        stale: false,
      },
    ],
    verifiedFacts: [
      { fact: "VP Engineering at Halden Analytics since January 2025; previously Head of Platform at Fernbrook Payments.", sourceUrl: "pasted-notes", sourceDate: null },
      { fact: "Halden raised a £28m Series B in September 2026, partly to grow the engineering team.", sourceUrl: "https://halden-analytics.example/blog/series-b", sourceDate: "2026-09-17" },
      { fact: "Gave the talk 'On-call without burnout' at NorthDevOps 2026.", sourceUrl: "https://northdevops.example/2026/talks/on-call-without-burnout", sourceDate: "2026-05-21" },
      { fact: "Halden is hiring a Staff SRE to mature its post-incident review process.", sourceUrl: "https://halden-analytics.example/careers/staff-sre", sourceDate: "2026-11-02" },
    ],
    inferences: [
      { inference: "Probably owns the tooling budget for on-call and incident management.", basis: "VP Engineering at a ~120-person scale-up; platform background." },
      { inference: "Likely sceptical of tools that add more alerts or dashboards.", basis: "Her talk's emphasis on reducing pager load." },
    ],
    landmines: {
      sensitivities: [
        "Halden had a public 4-hour outage in October; it's fine to know, but don't open with it. It'll feel like ambulance-chasing.",
        "Don't pitch 'more visibility' or 'more alerts': she's spoken against exactly that.",
      ],
      toneAdvice: "Peer-level and technical. She was an SRE: be precise, skip the buzzwords, and ask a sharp question rather than presenting. Respect her time; offer to get off the phone quickly.",
      askSuggestion: "A 15-minute call next week to compare notes on on-call during a hiring wave. Not a demo.",
    },
    scripts: {
      coldEmailSubject: "on-call after the series b",
      coldEmail:
        "Hi Priya,\n\nCongrats on the Series B. Fifteen engineering hires usually means the on-call rota doubles before the runbooks do.\n\nYour NorthDevOps point that pager load is a leadership metric stuck with me. Tideline helps teams like yours cut alert noise and make post-mortems consistent as they scale.\n\nWorth a 15-minute swap of notes next week?\n\n[Your name]",
      callOpener:
        "Hi Priya, it's [Your name] from Tideline. This is a cold call, so feel free to hang up, but could I have 30 seconds to tell you why I rang? … Thanks. With fifteen engineers joining after the Series B, most VPs I speak to find on-call gets noisier before it gets better. I'm curious how you're thinking about that.",
      linkedinNote:
        "Hi Priya, enjoyed your NorthDevOps talk on on-call without burnout. I work on incident tooling and would value following your thinking as Halden scales.",
    },
    objections: [
      {
        label: "Just send me an email",
        pivot: "Happy to. So it's actually useful and not another brochure, what's the bigger headache right now: alert noise, or post-mortems that never get followed up? …",
      },
      {
        label: "We already use a competitor",
        pivot: "Makes sense, most teams your size have something in place. Out of interest, is it coping with all the new joiners on call, or is that still on your Staff SRE hire's list? …",
      },
      {
        label: "No budget right now",
        pivot: "Understood, especially straight after a raise when every line is spoken for. Would it be worth a short call in the new year, when the Staff SRE is in seat and you're planning tooling?",
      },
      {
        label: "Bad time",
        pivot: "No problem at all, I'll be quick to get off. Is there a better 10 minutes later this week, or shall I just send two lines by email?",
      },
    ],
    footprint: [
      {
        category: "Podcast & video",
        title: "The Pager Diaries, episode 41: “Scaling on-call without scaling burnout”",
        detail: "45-minute guest slot. Strong quotes on runbook debt and new-joiner rotas.",
        sourceUrl: "https://pagerdiaries.example/episodes/41",
        sourceDate: "2026-08-14",
        stale: false,
      },
      {
        category: "Podcast & video",
        title: "On-call without burnout (NorthDevOps 2026)",
        detail: "Conference talk; slides and video on the speaker page.",
        sourceUrl: "https://northdevops.example/2026/talks/on-call-without-burnout",
        sourceDate: "2026-05-21",
        stale: false,
      },
      {
        category: "Own writing & code",
        title: "“Pager load is a leadership metric” (her blog)",
        detail: "First-person essay arguing VPs should own alert volume. Quote it, don't pitch against it.",
        sourceUrl: "https://calmplatforms.example/pager-load-is-a-leadership-metric",
        sourceDate: "2026-03-02",
        stale: false,
      },
      {
        category: "Own writing & code",
        title: "halden/oncall-handbook (public GitHub repo)",
        detail: "Halden's open on-call handbook; she's the top contributor. Last commit in October.",
        sourceUrl: "https://github.example/halden/oncall-handbook",
        sourceDate: "2026-10-28",
        stale: false,
      },
      {
        category: "Commercial catalyst",
        title: "£28m Series B, earmarked for platform scale-up and 15 engineering hires",
        detail: "Within the last 90 days.",
        sourceUrl: "https://halden-analytics.example/blog/series-b",
        sourceDate: "2026-09-17",
        stale: false,
      },
    ],
    corporate: {
      source: "companies-house-api",
      company: {
        name: "Halden Analytics Ltd",
        number: "FW104233",
        status: "Active",
        incorporatedOn: "2018-04-11",
        city: "Manchester",
        sic: [
          { code: "62012", label: "Business and domestic software development" },
          { code: "63110", label: "Data processing, hosting and related" },
        ],
        url: "https://companies-house.example/company/FW104233",
      },
      officer: {
        name: "Priya Natarajan-Hale",
        role: "Director",
        appointedOn: "2025-02-03",
        isPsc: false,
        otherActive: [{ company: "Northern SRE Collective CIC", role: "Director", appointedOn: "2023-06-14" }],
        url: "https://companies-house.example/officers/FWOFF0042/appointments",
      },
      signals: [
        {
          label: "New shares allotted",
          detail: "A share allotment (SH01) often follows a funding round. It matches the Series B.",
          date: "2026-09-22",
          tone: "positive",
          url: "https://companies-house.example/company/FW104233/filing-history",
        },
        {
          label: "1 new officer in the last year",
          detail: "Elena Marsh (director), appointed as CFO after the raise. Leadership change can reopen buying decisions.",
          date: "2026-10-01",
          tone: "positive",
          url: "https://companies-house.example/company/FW104233/officers",
        },
        {
          label: "Confirmation statement filed",
          detail: "Company details are up to date at Companies House.",
          date: "2026-04-15",
          tone: "neutral",
          url: "https://companies-house.example/company/FW104233/filing-history",
        },
      ],
      notes: [],
      retrievedAt: "2026-12-01T18:30:00.000Z",
    },
    osintContacts: [],
    meta: meta("sdr", [
      { url: "https://pagerdiaries.example/episodes/41", title: "Episode 41: Scaling on-call without scaling burnout", pageAge: "August 14, 2026" },
      { url: "https://calmplatforms.example/pager-load-is-a-leadership-metric", title: "Pager load is a leadership metric", pageAge: "March 2, 2026" },
      { url: "https://github.example/halden/oncall-handbook", title: "halden/oncall-handbook", pageAge: "October 28, 2026" },
      { url: "https://halden-analytics.example/blog/series-b", title: "Halden Analytics raises £28m Series B", pageAge: "September 17, 2026" },
      { url: "https://northdevops.example/2026/talks/on-call-without-burnout", title: "On-call without burnout | NorthDevOps 2026", pageAge: "May 21, 2026" },
      { url: "https://halden-analytics.example/careers/staff-sre", title: "Staff Site Reliability Engineer | Halden Analytics", pageAge: "November 2, 2026" },
      { url: "https://manchester-tech-weekly.example/halden-outage-october", title: "Halden Analytics restores service after four-hour outage", pageAge: "October 8, 2026" },
    ]),
  },
};

export const DEMO_FIXTURES: Fixture[] = [isla, marcus, priya].map((f) => ({
  ...f,
  dossier: { ...f.dossier, meta: { ...f.dossier.meta, bannedPhrases: scanDossierText(f.dossier) } } as Dossier,
}));

export function fixturesForMode(mode: Mode) {
  return DEMO_FIXTURES.filter((f) => f.input.mode === mode);
}

/** Picks a fixture for a demo lookup, cycling so repeated lookups show variety. */
export function pickFixture(mode: Mode, index: number): Fixture {
  const list = fixturesForMode(mode);
  return list[((index % list.length) + list.length) % list.length]!;
}
