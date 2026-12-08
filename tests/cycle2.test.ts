import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { mapAnthropicError } from "@/lib/server/anthropic";
import { clientIp } from "@/lib/server/guard";
import { DEMO_FIXTURES } from "@/lib/fixtures/demo";
import { templateDebrief } from "@/lib/debrief/templates";
import { OUTCOMES } from "@/lib/schema";

const apiErr = (status: number, message: string) =>
  Anthropic.APIError.generate(status, { type: "error", error: { type: "x", message } }, message, new Headers());

describe("Anthropic error mapping", () => {
  it("maps each failure to a plain-English, typed error", () => {
    expect(mapAnthropicError(apiErr(401, "invalid x-api-key"), "m").code).toBe("invalid_key");
    expect(mapAnthropicError(apiErr(400, "Your credit balance is too low to access the Anthropic API."), "m").code).toBe("no_credit");
    expect(mapAnthropicError(apiErr(404, "model: claude-nope"), "claude-nope").message).toContain("claude-nope");
    expect(mapAnthropicError(apiErr(429, "rate"), "m").code).toBe("anthropic_rate_limited");
    expect(mapAnthropicError(apiErr(529, "overloaded"), "m").code).toBe("overloaded");
    expect(mapAnthropicError(new Anthropic.APIConnectionTimeoutError(), "m").code).toBe("timeout");
    expect(mapAnthropicError(new Error("boom"), "m").code).toBe("upstream_error");
  });
  it("never echoes an API key back", () => {
    const e = mapAnthropicError(apiErr(400, "bad key sk-ant-api03-SECRET_value-123 here"), "m");
    expect(e.message).not.toContain("SECRET");
    expect(e.message).toContain("[redacted]");
  });
});

describe("rate-limit identity", () => {
  it("prefers x-real-ip over a spoofable x-forwarded-for", () => {
    const r = new Request("http://x", { headers: { "x-forwarded-for": "6.6.6.6", "x-real-ip": "1.2.3.4" } });
    expect(clientIp(r)).toBe("1.2.3.4");
  });
});

describe("spoken copy", () => {
  it("has no semicolons in anything a caller reads aloud", () => {
    for (const f of DEMO_FIXTURES) {
      const spoken = [...f.dossier.objections.map((o) => o.pivot)];
      if (f.dossier.mode === "telethon") spoken.push(f.dossier.scripts.opener, f.dossier.scripts.transitionToAsk, ...f.dossier.scripts.rapportQuestions);
      else spoken.push(f.dossier.scripts.callOpener);
      for (const line of spoken) expect(line).not.toContain(";");
    }
    for (const mode of ["telethon", "sdr"] as const) {
      const r = templateDebrief({ mode, outcome: "Voicemail", notes: "", prospect: { name: "Jo Bloggs", role: "", company: "Acme" } });
      if (r.followUp.kind === "voicemail") expect(r.followUp.script).not.toContain(";");
    }
  });
  it("debrief templates are free of banned phrases for every outcome and mode", () => {
    for (const mode of ["telethon", "sdr"] as const)
      for (const outcome of OUTCOMES) expect(templateDebrief({ mode, outcome, notes: "- reaching out next week", prospect: { name: "Jo", role: "", company: "" } }).bannedPhrases.map((b) => b.field)).not.toContain("Follow-up email");
  });
});
