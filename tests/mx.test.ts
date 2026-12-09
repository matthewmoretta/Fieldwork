import { beforeEach, describe, expect, it } from "vitest";
import { clearMxCache, verifyEmails, type Resolver } from "@/lib/server/mx";

const err = (code: string) => Object.assign(new Error(code), { code });
const fake = (mx: Record<string, unknown>, a: Record<string, string[]> = {}): Resolver & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    resolveMx: async (d) => {
      calls.push(d);
      const v = mx[d];
      if (v instanceof Error) throw v;
      if (v === "hang") return new Promise(() => {});
      return (v as { exchange: string; priority: number }[]) ?? Promise.reject(err("ENOTFOUND"));
    },
    resolve4: async (d) => {
      if (a[d]) return a[d]!;
      throw err("ENODATA");
    },
  };
};

describe("MX verification", () => {
  beforeEach(() => clearMxCache());

  it("passes a domain with mail servers and reports the top-priority host", async () => {
    const r = await verifyEmails(["Priya@Halden.co.uk"], fake({ "halden.co.uk": [{ exchange: "alt.mx.example.", priority: 20 }, { exchange: "mx1.mail.example.", priority: 10 }] }));
    expect(r[0]).toMatchObject({ email: "priya@halden.co.uk", status: "valid", mailHost: "mx1.mail.example", suggestion: null });
  });

  it("flags dead domains, null MX, and A-record-only domains", async () => {
    const res = fake({ "gone.co.uk": err("ENOTFOUND"), "nomail.co.uk": [{ exchange: ".", priority: 0 }], "aonly.co.uk": err("ENODATA") }, { "aonly.co.uk": ["192.0.2.1"] });
    const r = await verifyEmails(["a@gone.co.uk", "b@nomail.co.uk", "c@aonly.co.uk"], res);
    expect(r.map((x) => x.status)).toEqual(["no-domain", "no-mail", "no-mx-a-only"]);
  });

  it("suggests the fix for an obvious typo", async () => {
    const r = await verifyEmails(["jo@gmial.com"], fake({}));
    expect(r[0]).toMatchObject({ status: "no-domain", suggestion: "jo@gmail.com" });
    expect(r[0]!.message).toContain("Did you mean jo@gmail.com?");
  });

  it("times out quickly instead of hanging the request", async () => {
    const r = await verifyEmails(["a@slow.co.uk"], fake({ "slow.co.uk": "hang" }), 50);
    expect(r[0]!.status).toBe("timeout");
  });

  it("never looks up reserved demo domains, and caches by domain", async () => {
    const res = fake({ "acme.co.uk": [{ exchange: "mx.acme.co.uk", priority: 1 }] });
    const r = await verifyEmails(["x@halden.example", "a@acme.co.uk", "b@acme.co.uk"], res);
    expect(r[0]!.status).toBe("reserved");
    await verifyEmails(["c@acme.co.uk"], res);
    expect(res.calls).toEqual(["acme.co.uk"]);
  });

  it("treats a failed lookup for a major provider as 'unchecked', not a dead domain", async () => {
    const r = await verifyEmails(["someone@gmail.com"], fake({ "gmail.com": err("ENOTFOUND") }));
    expect(r[0]!.status).toBe("error");
  });

  it("rejects junk without a lookup", async () => {
    const r = await verifyEmails(["not-an-email"], fake({}));
    expect(r[0]!.status).toBe("invalid");
  });
});
