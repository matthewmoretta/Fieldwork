import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as research } from "@/app/api/research/route";
import { POST as status } from "@/app/api/status/route";
import { resetRateLimits } from "@/lib/server/guard";
import { hasAnchor } from "@/lib/schema";
import { personalise } from "@/lib/text";
import { migrateRecords } from "@/lib/client/persist";

const req = (body: string, headers: Record<string, string> = { "x-app-passcode": "vitest-only-passcode" }) =>
  new Request("http://localhost/api/research", { method: "POST", body, headers: { "content-type": "application/json", ...headers } });

describe("API routes (red team)", () => {
  beforeEach(() => resetRateLimits());

  it("rejects a missing passcode when public access is off", async () => {
    process.env.PUBLIC_ACCESS = "off";
    const r = await status(new Request("http://localhost/api/status", { method: "POST" }));
    delete process.env.PUBLIC_ACCESS;
    expect(r.status).toBe(401);
  });

  it("refuses to research a bare name, even if the browser check is bypassed", async () => {
    const r = await research(req(JSON.stringify({ prospect: { mode: "sdr", fullName: "Jo Bloggs" } })));
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: { message: string } }).error.message).toMatch(/bare name/);
  });

  it("says an oversized body is too large, not 'invalid JSON'", async () => {
    const r = await research(req(JSON.stringify({ prospect: { mode: "sdr", fullName: "Jo", pastedNotes: "x".repeat(1_100_000) } })));
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: { message: string } }).error.message).toMatch(/too large/);
  });

  it("rejects truncated JSON", async () => {
    const r = await research(req('{"prospect": {"mode": "sdr", "fullName": "Jo'));
    expect(r.status).toBe(400);
  });

  it("asks for a key when the request is valid but no key exists", async () => {
    const old = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    const r = await research(req(JSON.stringify({ prospect: { mode: "sdr", fullName: "Jo Bloggs", roleCompany: "CTO, Acme", pastedNotes: "y".repeat(35_000) } })));
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("no_api_key");
    if (old) process.env.ANTHROPIC_API_KEY = old;
  });
});

describe("anchors and placeholders", () => {
  it("needs something besides the name", () => {
    expect(hasAnchor({ roleCompany: "", university: "", gradYear: "", linkedinUrl: "", clue: "  ", pastedNotes: "" })).toBe(false);
    expect(hasAnchor({ roleCompany: "", university: "", gradYear: "2004", linkedinUrl: "", clue: "", pastedNotes: "" })).toBe(true);
  });
  it("fills the caller's name into scripts", () => {
    expect(personalise("Hi, it's [Caller name] and [Your name]", "Sam")).toBe("Hi, it's Sam and Sam");
    expect(personalise("Hi, it's [Caller name]", "  ")).toBe("Hi, it's [Caller name]");
  });
});

describe("corrupt saved dossiers", () => {
  it("are dropped and marked for a re-run instead of crashing the page", () => {
    const [r] = migrateRecords({ version: 2, data: [{ id: "a", input: { fullName: "X" }, status: "Ready", dossier: { name: "X" }, calls: [], edits: {} }] });
    expect(r!.dossier).toBeNull();
    expect(r!.status).toBe("Failed");
    expect(r!.error?.message).toMatch(/Research again/);
  });
});

describe("passcode with nothing hard-coded (v3)", () => {
  it("locks every route in production when APP_PASSCODE is unset (public access off), and opens only in development", async () => {
    const { passcodeConfig, checkPasscode } = await import("@/lib/server/guard");
    const was = process.env.APP_PASSCODE;
    vi.stubEnv("PUBLIC_ACCESS", "off");
    delete process.env.APP_PASSCODE;
    vi.stubEnv("NODE_ENV", "production");
    expect(passcodeConfig().lockedInProd).toBe(true);
    const r = await status(new Request("http://localhost/api/status", { method: "POST", headers: { "x-app-passcode": "anything-at-all" } }));
    expect(r.status).toBe(401);
    expect(((await r.json()) as { error: { message: string } }).error.message).toMatch(/set APP_PASSCODE/);
    vi.stubEnv("NODE_ENV", "development");
    expect(checkPasscode(new Request("http://x"))).toBe(true);
    vi.unstubAllEnvs();
    process.env.APP_PASSCODE = was;
  });
});
