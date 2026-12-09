import { z } from "zod";
import { errorResponse, gate, okResponse, readJson } from "@/lib/server/guard";
import { hunterVerify, lookupAll, resolveDbKeys, splitName } from "@/lib/server/b2bFetch";
import { verifyEmails } from "@/lib/server/mx";
import { aiCrossCheck } from "@/lib/server/overseerAi";
import { resolveLlm } from "@/lib/server/llm";
import { deriveContext, gatherCandidates, resolveContacts, type MxState, type VerifierState } from "@/lib/overseer";
import { domainFrom, type DbResult } from "@/lib/b2b";
import { MAX_PASTE_CHARS } from "@/lib/schema";
import { createDeadline } from "@/lib/server/anthropic";

// See app/api/research/route.ts for notes on this limit.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const Body = z.object({
  prospect: z.object({
    fullName: z.string().trim().min(2).max(120),
    company: z.string().trim().max(160).nullable().default(null),
    domain: z.string().trim().max(200).nullable().default(null),
    linkedinUrl: z.string().trim().max(300).nullable().default(null),
    location: z.string().trim().max(120).nullable().default(null),
  }),
  paste: z.string().max(200_000).default(""),
  manualPhone: z.string().max(40).default(""),
  manualEmail: z.string().max(160).default(""),
  osint: z
    .array(z.object({ type: z.enum(["phone", "email"]), value: z.string().max(200), display: z.string().max(200), url: z.string().max(600), title: z.string().max(300), engines: z.array(z.string().max(20)).max(5) }))
    .max(30)
    .default([]),
  signals: z.array(z.string().max(300)).max(10).default([]),
  useDatabases: z.boolean().default(false),
});

/**
 * The contact Overseer: databases (Apollo, Prospeo, Hunter, Lusha), the
 * extension dump, public snippets, MX and verifier checks, consensus scoring,
 * evidence override and, only for real conflicts, an AI cross-check on
 * masked candidates. Every external call is bounded and settled independently.
 */
export async function POST(req: Request) {
  const g = gate(req, "enrich-contact", { limit: 20 });
  if (!g.ok) return g.response;
  let body: unknown;
  try {
    body = await readJson(req, 400_000);
  } catch {
    return errorResponse("bad_request", "The request body wasn't valid JSON.");
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) return errorResponse("bad_request", parsed.error.issues[0]?.message ?? "Invalid request.");
  const b = parsed.data;
  const deadline = createDeadline();

  // 1. Databases (only when asked: they spend credits).
  const keys = resolveDbKeys(req);
  const { firstName, lastName } = splitName(b.prospect.fullName);
  const databases: DbResult[] = b.useDatabases
    ? await lookupAll(keys, { firstName, lastName, fullName: b.prospect.fullName, company: b.prospect.company, domain: domainFrom(b.prospect.domain), linkedinUrl: b.prospect.linkedinUrl }, 9_000)
    : [];

  // 2. Context: current employer and domain, previous employers.
  const context = deriveContext({ company: b.prospect.company, location: b.prospect.location, pastedText: b.paste }, databases);
  if (!context.currentDomain && b.prospect.domain) context.currentDomain = domainFrom(b.prospect.domain);

  // 3. MX for every email; Hunter verifier for up to two work emails (it costs half a credit each).
  const input = { paste: { text: b.paste.slice(0, MAX_PASTE_CHARS), manualPhone: b.manualPhone, manualEmail: b.manualEmail }, databases, osint: b.osint, context };
  const emails = [...gatherCandidates(input).values()].filter((c) => c.type === "email").map((c) => c.value);
  const [mxSettled, verifierSettled] = await Promise.allSettled([
    emails.length ? verifyEmails(emails) : Promise.resolve([]),
    keys.Hunter && b.useDatabases
      ? Promise.allSettled(emails.filter((e) => !/@(gmail|googlemail|hotmail|outlook|yahoo|icloud)\./.test(e)).slice(0, 2).map((e) => hunterVerify(keys.Hunter!, e, 8_000)))
      : Promise.resolve([]),
  ]);
  const mx: Record<string, MxState> = {};
  if (mxSettled.status === "fulfilled") for (const r of mxSettled.value) mx[r.email] = r.status;
  const verifier: Record<string, VerifierState> = {};
  if (verifierSettled.status === "fulfilled") for (const s of verifierSettled.value) if (s.status === "fulfilled" && s.value) verifier[s.value.email] = s.value.status;

  // 4. Rules first; the AI only looks at what the rules couldn't settle.
  let result = resolveContacts({ ...input, mx, verifier });
  const llm = resolveLlm(req);
  if (llm && result.conflicts.length && deadline.remaining() > 8_000) {
    result = await aiCrossCheck(result, llm, b.signals, Math.min(15_000, deadline.remaining() - 2_000));
  }

  return okResponse({
    result,
    databases: databases.map((d) => ({ source: d.source, status: d.status, message: d.message, found: d.contacts.length })),
    usedDatabases: b.useDatabases,
  });
}
