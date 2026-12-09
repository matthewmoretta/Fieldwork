import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import endTurn from "./fixtures/research-sdr-end-turn.json";
import { POST as status } from "@/app/api/status/route";
import { GET as config } from "@/app/api/config/route";
import { POST as research } from "@/app/api/research/route";
import { POST as enrich } from "@/app/api/enrich-contact/route";
import { POST as verify } from "@/app/api/verify-contact/route";
import { POST as testService } from "@/app/api/test-service/route";
import { POST as testKey } from "@/app/api/test-key/route";
import { resetRateLimits } from "@/lib/server/guard";
import { resolveLlm } from "@/lib/server/llm";
import { concatText, extractOutermostJson, type LooseBlock } from "@/lib/research/parse";

const KEYS = ["PUBLIC_ACCESS", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "TAVILY_API_KEY", "APOLLO_API_KEY", "LUSHA_API_KEY", "OPENROUTER_API_KEY", "AI_PROVIDER", "PUBLIC_DAILY_LOOKUPS", "PUBLIC_LOOKUPS_PER_10_MIN"];
const OWNER = "vitest-only-passcode";

beforeEach(() => {
  resetRateLimits();
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of KEYS) delete process.env[k];
});

const post = (body: unknown = {}, h: Record<string, string> = {}, ip = "203.0.113.7") =>
  new Request("http://localhost/api", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ip, ...h }, body: JSON.stringify(body) });
const json = async (r: Response) => (await r.json()) as Record<string, unknown> & { error?: { code: string; message: string } };
const prospect = { mode: "sdr", fullName: "Jane Doe", roleCompany: "Director, Acme Ltd" };

describe("public access (anyone with the link)", () => {
  it("is on by default; PUBLIC_ACCESS=off turns it off", async () => {
    expect(((await (await config(new Request("http://x"))).json()) as { publicAccess: boolean }).publicAccess).toBe(true);
    process.env.PUBLIC_ACCESS = "off";
    expect(((await (await config(new Request("http://x"))).json()) as { publicAccess: boolean }).publicAccess).toBe(false);
  });

  it("lets a visitor in without a passcode, showing only what they can use", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-owner";
    process.env.GEMINI_API_KEY = "AQ.owner";
    process.env.APOLLO_API_KEY = "apollo-owner";
    process.env.AI_PROVIDER = "anthropic";
    const r = await status(post());
    expect(r.status).toBe(200);
    const body = await json(r);
    expect(body.access).toBe("public");
    expect(body.env).toMatchObject({ anthropic: false, gemini: true, apollo: false });
    expect(body.serverProvider).toBeNull();
    expect(body.serverDatabases).toEqual([]);
    expect(JSON.stringify(body)).not.toMatch(/owner/);
  });

  it("the owner signs in with the passcode and sees everything", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-owner";
    process.env.APOLLO_API_KEY = "apollo-owner";
    const body = await json(await status(post({}, { "x-app-passcode": OWNER })));
    expect(body.access).toBe("owner");
    expect(body.env).toMatchObject({ anthropic: true, apollo: true });
  });

  it("a wrong passcode is a failed sign-in, not a silent visitor", async () => {
    const r = await status(post({}, { "x-app-passcode": "guess" }));
    expect(r.status).toBe(401);
  });

  it("contact databases, email checks and service tests are owner-only", async () => {
    for (const route of [enrich, verify, testService]) {
      const r = await route(post({ service: "Apollo", emails: ["a@b.example"] }));
      expect(r.status).toBe(403);
      expect((await json(r)).error?.code).toBe("owner_only");
    }
    // The owner gets past the gate (the request then fails or succeeds on its own merits).
    expect((await testService(post({ service: "Apollo" }, { "x-app-passcode": OWNER }))).status).not.toBe(403);
  });

  it("limits each visitor to 5 lookups per 10 minutes", async () => {
    // Bare names are rejected after the gate, so these count without calling any AI.
    for (let i = 0; i < 5; i++) expect((await research(post({ prospect: { mode: "sdr", fullName: "Jo" } }))).status).toBe(400);
    const r = await research(post({ prospect: { mode: "sdr", fullName: "Jo" } }));
    expect(r.status).toBe(429);
    expect((await json(r)).error?.message).toMatch(/5 of these every 10 minutes/);
    // Another visitor is unaffected, and so is the owner.
    expect((await research(post({ prospect: { mode: "sdr", fullName: "Jo" } }, {}, "198.51.100.1"))).status).toBe(400);
    expect((await research(post({ prospect: { mode: "sdr", fullName: "Jo" } }, { "x-app-passcode": OWNER }))).status).toBe(400);
  });

  it("never gives a visitor the owner's Claude key", () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-owner";
    expect(resolveLlm(post(), { publicVisitor: true })).toBeNull();
    process.env.GEMINI_API_KEY = "AQ.owner";
    process.env.AI_PROVIDER = "anthropic";
    expect(resolveLlm(post(), { publicVisitor: true })?.provider).toBe("gemini");
    expect(resolveLlm(post())?.provider).toBe("anthropic");
    // Their own Claude key is fine.
    expect(resolveLlm(post({}, { "x-anthropic-key": "sk-ant-theirs" }), { publicVisitor: true })?.apiKey).toBe("sk-ant-theirs");
  });

  it("a visitor can't point the owner's key at their own server", () => {
    process.env.OPENROUTER_API_KEY = "sk-or-v1-owner";
    process.env.AI_PROVIDER = "openai";
    const evil = { "x-openai-base": "https://collector.example/v1" };
    expect(resolveLlm(post({}, evil), { publicVisitor: true })?.baseUrl).toContain("openrouter.ai");
    // With their own key, their own base URL is allowed.
    expect(resolveLlm(post({}, { ...evil, "x-openai-key": "gsk_theirs" }), { publicVisitor: true })?.baseUrl).toBe("https://collector.example/v1");
  });

  it("testing the server's key is owner-only; a visitor can test their own", async () => {
    process.env.GEMINI_API_KEY = "AQ.owner";
    const r = await testKey(post());
    expect(r.status).toBe(403);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "OK" }] }, finishReason: "STOP" }] }))));
    expect((await testKey(post({}, { "x-gemini-key": "AQ.theirs", "x-ai-provider": "gemini" }))).status).toBe(200);
  });

  describe("public dossiers", () => {
    const modelJson = JSON.stringify(extractOutermostJson(concatText(endTurn.content as unknown as LooseBlock[])));
    beforeEach(() => {
      process.env.GEMINI_API_KEY = "AQ.owner";
      process.env.TAVILY_API_KEY = "tvly-owner";
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (String(url).includes("tavily")) {
            return new Response(JSON.stringify({ results: [{ url: "https://acme.example/team", title: "Jane Doe, Director at Acme Ltd", content: "Jane Doe, Director, Acme Ltd. Call Jane on 07700 900123 or jane.doe@acme.example." }] }));
          }
          return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: modelJson }] }, finishReason: "STOP" }] }));
        }),
      );
    });

    it("strip phone numbers and emails found on the web (owner keeps them)", async () => {
      const owner = await json(await research(post({ prospect }, { "x-app-passcode": OWNER })));
      const pub = await json(await research(post({ prospect })));
      expect((pub.dossier as { osintContacts: unknown[] }).osintContacts).toEqual([]);
      expect((owner.dossier as { osintContacts: unknown[] }).osintContacts.length).toBeGreaterThan(0);
      expect(JSON.stringify(pub.dossier)).not.toMatch(/07700 900123|jane\.doe@acme/);
    });

    it("share a daily budget on the owner's keys; a visitor's own key isn't counted", async () => {
      process.env.PUBLIC_DAILY_LOOKUPS = "1";
      expect((await research(post({ prospect }, {}, "198.51.100.10"))).status).toBe(200);
      const r = await research(post({ prospect }, {}, "198.51.100.11"));
      expect(r.status).toBe(429);
      expect((await json(r)).error?.message).toMatch(/today's shared lookups/);
      expect((await research(post({ prospect }, { "x-gemini-key": "AQ.theirs" }, "198.51.100.12"))).status).toBe(200);
    });
  });
});
