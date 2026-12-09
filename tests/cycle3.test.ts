import { describe, expect, it, vi } from "vitest";
import { safeHref } from "@/lib/text";
import { ProspectInputSchema } from "@/lib/schema";

describe("links", () => {
  it("only lets http(s) URLs into an href", () => {
    expect(safeHref("https://halden.example/a")).toBe("https://halden.example/a");
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("data:text/html,<b>x</b>")).toBeUndefined();
    expect(safeHref("pasted-notes")).toBeUndefined();
    expect(safeHref(null)).toBeUndefined();
  });
});

describe("security headers", () => {
  it("sends a locked-down Content-Security-Policy in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    const config = (await import("@/next.config")).default;
    const rules = await config.headers!();
    const csp = rules[0]!.headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    vi.unstubAllEnvs();
  });
});

describe("input limits", () => {
  it("explains an absurdly large paste in plain English", () => {
    const r = ProspectInputSchema.safeParse({ mode: "sdr", fullName: "Jo Bloggs", pastedNotes: "x".repeat(500_001) });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]!.message).toMatch(/enormous/);
  });
});
