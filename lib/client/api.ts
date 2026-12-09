"use client";

import { z } from "zod";
import {
  ApiErrorSchema,
  CorporateFootprintSchema,
  type CorporateFootprint,
  DebriefResponseSchema,
  ResearchResponseSchema,
  StatusResponseSchema,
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
import { getState, isDemo, lock } from "./store";

export type ClientError = { code: ErrorCode | "client_error"; message: string; retryable: boolean };
export type Result<T> = { ok: true; value: T } | { ok: false; error: ClientError };

function headers(passcode?: string): HeadersInit {
  const s = getState();
  const h: Record<string, string> = { "content-type": "application/json", "x-app-passcode": passcode ?? s.passcode };
  if (s.settings.apiKey) h["x-anthropic-key"] = s.settings.apiKey;
  if (s.settings.model) h["x-anthropic-model"] = s.settings.model;
  if (s.settings.companiesHouseKey) h["x-companies-house-key"] = s.settings.companiesHouseKey;
  return h;
}

async function call<T>(path: string, body: unknown, schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown } }, opts: { signal?: AbortSignal; passcode?: string } = {}): Promise<Result<T>> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: headers(opts.passcode), body: JSON.stringify(body ?? {}), signal: opts.signal });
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
    if (data.error!.code === "unauthorised" && !opts.passcode) lock();
    return { ok: false, error: data.error! };
  }
  return { ok: true, value: data as T };
}

export async function checkStatus(passcode: string) {
  return call<{ hasServerKey: boolean; serverModel: string; hasServerCompaniesHouseKey: boolean }>("/api/status", {}, StatusResponseSchema, { passcode });
}

export async function fetchConfig(): Promise<{ passcodeMissingInProduction: boolean; passcodeOffInDevelopment: boolean }> {
  try {
    const r = await fetch("/api/config", { cache: "no-store" });
    const j = (await r.json()) as { passcodeMissingInProduction?: unknown; passcodeOffInDevelopment?: unknown };
    return { passcodeMissingInProduction: j.passcodeMissingInProduction === true, passcodeOffInDevelopment: j.passcodeOffInDevelopment === true };
  } catch {
    return { passcodeMissingInProduction: false, passcodeOffInDevelopment: false };
  }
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
