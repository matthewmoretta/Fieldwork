"use client";

import { z } from "zod";
import {
  ApiErrorSchema,
  CorporateFootprintSchema,
  EnvStatusResponseSchema,
  type EnvFlags,
  type CorporateFootprint,
  DebriefResponseSchema,
  ResearchResponseSchema,
  StatusOrErrorSchema,
  TestKeyResponseSchema,
  type CallerContext,
  type DebriefRequestDraft,
  type DebriefResult,
  type Dossier,
  type ErrorCode,
  type ProspectInput,
} from "@/lib/schema";
import { pickFixture } from "@/lib/fixtures/demo";
import { templateDebrief } from "@/lib/debrief/templates";
import { getState, isDemo, lock, setEnvFlags, unlock } from "./store";
import type { DbStatusLine, Enrichment, ProspectRecord } from "./types";
import type { OverseerResult } from "@/lib/overseer";
import { domainMatchesCompany } from "@/lib/overseer";

export type ClientError = { code: ErrorCode | "client_error"; message: string; retryable: boolean };
export type Result<T> = { ok: true; value: T } | { ok: false; error: ClientError };

/**
 * Keys from Settings travel only to this app's own server, and only the ones a
 * route needs: AI keys to AI routes, search keys to research, database keys to
 * the Overseer.
 */
function headers(passcode?: string, path = ""): HeadersInit {
  const s = getState().settings;
  const h: Record<string, string> = { "content-type": "application/json", "x-app-passcode": passcode ?? getState().passcode };
  const set = (k: string, v: string) => {
    if (v) h[k] = v;
  };
  const ai = ["/api/research", "/api/debrief", "/api/test-key", "/api/enrich-contact"].includes(path);
  if (ai) {
    set("x-ai-provider", s.aiProvider ?? "");
    set("x-anthropic-key", s.apiKey);
    set("x-anthropic-model", s.model);
    set("x-gemini-key", s.geminiKey);
    set("x-gemini-model", s.geminiModel);
    set("x-openai-base", s.openaiBase);
    set("x-openai-key", s.openaiKey);
    set("x-openai-model", s.openaiModel);
  }
  if (["/api/research", "/api/companies-house", "/api/test-service"].includes(path)) set("x-companies-house-key", s.companiesHouseKey);
  if (["/api/research", "/api/test-service"].includes(path)) {
    set("x-tavily-key", s.tavilyKey);
    set("x-exa-key", s.exaKey);
    set("x-brave-key", s.braveKey);
  }
  if (["/api/enrich-contact", "/api/test-service"].includes(path)) {
    set("x-apollo-key", s.apolloKey);
    set("x-prospeo-key", s.prospeoKey);
    set("x-hunter-key", s.hunterKey);
    set("x-lusha-key", s.lushaKey);
  }
  return h;
}

async function call<T>(path: string, body: unknown, schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown } }, opts: { signal?: AbortSignal; passcode?: string } = {}): Promise<Result<T>> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: headers(opts.passcode, path), body: JSON.stringify(body ?? {}), signal: opts.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      return { ok: false, error: { code: "client_error", message: "Cancelled.", retryable: false } };
    }
    return { ok: false, error: { code: "client_error", message: "Couldn't reach the server. Check your connection.", retryable: true } };
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    const msg = res.status === 504 ? "The server timed out (over 60 seconds). Try again." : `The server returned an unreadable response (${res.status}).`;
    return { ok: false, error: { code: res.status === 504 ? "timeout" : "client_error", message: msg, retryable: true } };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, error: { code: "client_error", message: "The server's response didn't match what Fieldwork expected.", retryable: true } };
  }
  const data = parsed.data as { ok: boolean; error?: ClientError };
  if (!data.ok) {
    if (data.error!.code === "unauthorised" && !opts.passcode) void signOut();
    return { ok: false, error: data.error! };
  }
  return { ok: true, value: data as T };
}

export async function checkStatus(passcode: string) {
  return call<{ hasServerKey: boolean; serverModel: string; hasServerCompaniesHouseKey: boolean; hasServerGemini: boolean; hasServerOpenAI: boolean; serverProvider: string | null; serverSearch: string[]; serverDatabases: string[]; env?: EnvFlags; deployment?: "production" | "preview" | "development" | null; access?: "owner" | "public" }>("/api/status", {}, StatusOrErrorSchema, { passcode });
}

export async function fetchConfig(): Promise<{ publicAccess: boolean; passcodeMissingInProduction: boolean; passcodeOffInDevelopment: boolean }> {
  try {
    const r = await fetch("/api/config", { cache: "no-store" });
    const j = (await r.json()) as { publicAccess?: unknown; passcodeMissingInProduction?: unknown; passcodeOffInDevelopment?: unknown };
    return { publicAccess: j.publicAccess === true, passcodeMissingInProduction: j.passcodeMissingInProduction === true, passcodeOffInDevelopment: j.passcodeOffInDevelopment === true };
  } catch {
    return { publicAccess: false, passcodeMissingInProduction: false, passcodeOffInDevelopment: false };
  }
}

/** Opens the workspace as an anonymous visitor (public sites only). */
export async function enterAsVisitor(): Promise<boolean> {
  const r = await checkStatus("");
  if (r.ok) unlock("", r.value);
  return r.ok;
}

/** Owner sign-out: on a public site you stay in as a visitor; otherwise Fieldwork locks. */
export async function signOut() {
  lock();
  if (getState().publicAccess) await enterAsVisitor();
}

export async function testKey() {
  return call<{ model: string; message: string }>("/api/test-key", {}, TestKeyResponseSchema);
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

let demoCounter = 0;

/** Research, or a fixture with a simulated delay in Demo Mode. */
export async function research(prospect: ProspectInput, context: CallerContext, signal?: AbortSignal): Promise<Result<Dossier>> {
  if (isDemo()) {
    try {
      await sleep(900 + Math.random() * 900, signal);
    } catch {
      return { ok: false, error: { code: "client_error", message: "Cancelled.", retryable: false } };
    }
    const exact = [0, 1, 2]
      .map((i) => pickFixture(prospect.mode, i))
      .find((f) => f.input.fullName.toLowerCase() === prospect.fullName.trim().toLowerCase());
    const fixture = exact ?? pickFixture(prospect.mode, demoCounter++);
    const notes = exact
      ? ["Demo Mode: this is a sample dossier for a fictional person."]
      : [
          `Demo Mode: no research was done on “${prospect.fullName}”. This is a sample dossier for a fictional person (${fixture.input.fullName}), so you can try every feature without an API key.`,
        ];
    return {
      ok: true,
      value: { ...fixture.dossier, meta: { ...fixture.dossier.meta, generatedAt: new Date().toISOString(), notes } },
    };
  }
  const r = await call<{ dossier: Dossier }>("/api/research", { prospect, context }, ResearchResponseSchema, { signal });
  return r.ok ? { ok: true, value: r.value.dossier } : r;
}

/** Debrief: offline template in Demo Mode; AI-polished otherwise, falling back to the template if the call fails. */
export async function debrief(req: DebriefRequestDraft): Promise<{ result: DebriefResult; warning?: string }> {
  if (isDemo()) {
    await sleep(350);
    return { result: templateDebrief(req) };
  }
  const r = await call<{ debrief: DebriefResult }>("/api/debrief", req, DebriefResponseSchema);
  if (r.ok) return { result: r.value.debrief };
  return { result: templateDebrief(req), warning: `AI polish failed (${r.error.message}) so these notes use the offline template.` };
}

/* ------------------------------ contact check ----------------------------- */

export type MxResultClient = {
  email: string;
  domain: string;
  status: "valid" | "no-mx-a-only" | "no-mail" | "no-domain" | "reserved" | "timeout" | "error" | "invalid";
  mailHost: string | null;
  suggestion: string | null;
  message: string;
};

const VerifyResponseSchema = z.union([
  z.object({
    ok: z.literal(true),
    results: z.array(
      z.object({
        email: z.string(),
        domain: z.string(),
        status: z.enum(["valid", "no-mx-a-only", "no-mail", "no-domain", "reserved", "timeout", "error", "invalid"]),
        mailHost: z.string().nullable(),
        suggestion: z.string().nullable(),
        message: z.string(),
      }),
    ),
  }),
  ApiErrorSchema,
]);

const mxCache = new Map<string, MxResultClient>();

/** DNS MX check (free, works in Demo Mode too). Results are cached for the session. */
export async function verifyContacts(emails: string[]): Promise<Record<string, MxResultClient>> {
  const out: Record<string, MxResultClient> = {};
  const todo = emails.filter((e) => {
    const hit = mxCache.get(e);
    if (hit) out[e] = hit;
    return !hit;
  });
  if (todo.length) {
    const r = await call<{ results: MxResultClient[] }>("/api/verify-contact", { emails: todo.slice(0, 10) }, VerifyResponseSchema);
    if (r.ok) {
      for (const x of r.value.results) {
        if (x.status !== "timeout" && x.status !== "error") mxCache.set(x.email, x);
        out[x.email] = x;
      }
    }
  }
  return out;
}

/* ---------------------------- Companies House ---------------------------- */

const ChResponseSchema = z.union([z.object({ ok: z.literal(true), corporate: CorporateFootprintSchema.nullable() }), ApiErrorSchema]);

export async function lookupCompaniesHouse(company: string, person: string): Promise<Result<CorporateFootprint | null>> {
  const r = await call<{ corporate: CorporateFootprint | null }>("/api/companies-house", { company, person }, ChResponseSchema);
  return r.ok ? { ok: true, value: r.value.corporate } : r;
}

/* ----------------------------- v3: services ------------------------------ */

const TestServiceSchema = z.union([z.object({ ok: z.literal(true), message: z.string() }).passthrough(), ApiErrorSchema]);

/** The per-service "Test" buttons. The server reply has ok:true even when the key failed, so read `passed`. */
export async function testService(service: "Apollo" | "Prospeo" | "Hunter" | "Lusha" | "Tavily" | "Exa" | "Brave" | "CompaniesHouse"): Promise<{ passed: boolean; message: string }> {
  const r = await call<{ message: string; ok: boolean }>("/api/test-service", { service }, TestServiceSchema);
  if (!r.ok) return { passed: false, message: r.error.message };
  const raw = r.value as unknown as { message: string; ok: boolean; passed?: boolean };
  return { passed: raw.passed ?? true, message: raw.message };
}

const EnrichSchema = z.union([z.object({ ok: z.literal(true), result: z.unknown(), databases: z.array(z.unknown()), usedDatabases: z.boolean() }), ApiErrorSchema]);

export async function enrichContact(rec: ProspectRecord, useDatabases: boolean): Promise<Result<Enrichment>> {
  const d = rec.dossier;
  const firstLink = d?.hooks.find((h) => h.sourceUrl && d.company && domainMatchesCompany(new URL(h.sourceUrl).hostname.replace(/^www\./, ""), d.company))?.sourceUrl;
  const body = {
    prospect: {
      fullName: d?.name ?? rec.input.fullName,
      company: d?.company || guessCompanyClient(rec.input.roleCompany) || null,
      domain: firstLink ? new URL(firstLink).hostname : null,
      linkedinUrl: rec.input.linkedinUrl || null,
      location: d?.corporate?.company?.city ?? null,
    },
    paste: rec.input.pastedNotes ?? "",
    manualPhone: rec.input.phone ?? "",
    manualEmail: rec.input.email ?? "",
    osint: (d?.osintContacts ?? []).slice(0, 30),
    signals: [...(d?.hooks ?? []).map((h) => h.headline), ...(d?.corporate?.signals ?? []).map((s) => s.label)].slice(0, 10),
    useDatabases,
  };
  const r = await call<{ result: OverseerResult; databases: DbStatusLine[]; usedDatabases: boolean }>("/api/enrich-contact", body, EnrichSchema);
  if (!r.ok) return r;
  return { ok: true, value: { result: r.value.result, databases: r.value.databases, usedDatabases: r.value.usedDatabases, at: new Date().toISOString() } };
}

function guessCompanyClient(roleCompany: string | undefined): string | null {
  const parts = (roleCompany ?? "").split(/\s+at\s+|\s*@\s*|\s*,\s*|\s+\|\s+/i).map((x) => x.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 1]! : null;
}

/** Refreshes the server's env-key flags (booleans only). Called whenever Settings opens. */
export async function refreshEnvStatus(): Promise<boolean> {
  const r = await call<{ env: EnvFlags; provider: "anthropic" | "gemini" | "openai" | null; deployment?: "production" | "preview" | "development" | null; access?: "owner" | "public" }>("/api/env-status", {}, EnvStatusResponseSchema);
  if (r.ok) setEnvFlags(r.value.env, r.value.provider, r.value.deployment, r.value.access);
  return r.ok;
}
