import "server-only";
import { promises as dns } from "node:dns";
import { normaliseEmail, PERSONAL_DOMAINS, suggestDomain } from "@/lib/contacts";

/**
 * Lightweight email-domain check: does the domain actually accept email?
 * A DNS MX lookup, no paid verification API and no SMTP probing (which is
 * slow, often blocked, and can look like abuse to the receiving server).
 * It catches dead domains and typos; it can't confirm the mailbox exists.
 */

export type MxStatus = "valid" | "no-mx-a-only" | "no-mail" | "no-domain" | "reserved" | "timeout" | "error" | "invalid";

export type MxResult = {
  email: string;
  domain: string;
  status: MxStatus;
  mailHost: string | null;
  suggestion: string | null; // corrected email if the domain looks like a typo
  message: string;
};

export type Resolver = {
  resolveMx: (domain: string) => Promise<{ exchange: string; priority: number }[]>;
  resolve4: (domain: string) => Promise<string[]>;
};

const RESERVED = /(^|\.)(example|test|invalid|localhost|local)$/i;
const cache = new Map<string, { at: number; result: Omit<MxResult, "email" | "suggestion"> }>();
const TTL = 10 * 60_000;
const inFlight = new Map<string, Promise<Omit<MxResult, "email" | "suggestion">>>();

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function checkDomain(domain: string, resolver: Resolver, timeoutMs: number): Promise<Omit<MxResult, "email" | "suggestion">> {
  if (RESERVED.test(domain)) return { domain, status: "reserved", mailHost: null, message: "Reserved test domain (demo data), so it can't receive email." };
  try {
    const records = await withTimeout(resolver.resolveMx(domain), timeoutMs);
    // RFC 7505 "null MX": a single record pointing at "." means the domain refuses all mail.
    if (records.length === 1 && (records[0]!.exchange === "" || records[0]!.exchange === ".")) {
      return { domain, status: "no-mail", mailHost: null, message: "This domain says it doesn't accept email." };
    }
    if (records.length) {
      const top = [...records].sort((a, b) => a.priority - b.priority)[0]!;
      return { domain, status: "valid", mailHost: top.exchange.replace(/\.$/, ""), message: "Domain accepts email." };
    }
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "ETIMEOUT" || code === "ETIMEDOUT") return { domain, status: "timeout", mailHost: null, message: "DNS lookup timed out; try again." };
    if (code === "ENOTFOUND" || code === "NXDOMAIN") return { domain, status: "no-domain", mailHost: null, message: "This domain doesn't exist." };
    if (code !== "ENODATA") return { domain, status: "error", mailHost: null, message: "Couldn't check this domain right now." };
  }
  // No MX records: mail servers fall back to the A record (RFC 5321), so it might still work.
  try {
    const a = await withTimeout(resolver.resolve4(domain), timeoutMs);
    if (a.length) return { domain, status: "no-mx-a-only", mailHost: null, message: "No mail server listed; email may not arrive." };
  } catch {
    /* fall through */
  }
  return { domain, status: "no-domain", mailHost: null, message: "This domain doesn't exist or has no mail server." };
}

export async function verifyEmails(emails: string[], resolver: Resolver = dns, timeoutMs = 3_000, now = Date.now()): Promise<MxResult[]> {
  const unique = [...new Set(emails.map((e) => e.trim().toLowerCase()))].slice(0, 10);
  return Promise.all(
    unique.map(async (raw) => {
      const parsed = normaliseEmail(raw);
      if (!parsed) return { email: raw, domain: "", status: "invalid" as const, mailHost: null, suggestion: null, message: "Not a valid email address." };
      const [local, domain] = parsed.email.split("@") as [string, string];
      const typo = suggestDomain(domain);
      const suggestion = typo ? `${local}@${typo}` : null;
      const hit = cache.get(domain);
      let result = hit && now - hit.at < TTL ? hit.result : null;
      if (!result) {
        // Share one lookup between addresses on the same domain.
        let pending = inFlight.get(domain);
        if (!pending) {
          pending = checkDomain(domain, resolver, timeoutMs).finally(() => inFlight.delete(domain));
          inFlight.set(domain, pending);
        }
        result = await pending;
        if (result.status !== "timeout" && result.status !== "error") cache.set(domain, { at: now, result });
      }
      // gmail.com, outlook.com and the like always have mail servers. If DNS says otherwise,
      // the resolver failed (no network, a firewall), not the domain, so report it as unchecked.
      if (PERSONAL_DOMAINS.includes(domain) && (result.status === "no-domain" || result.status === "no-mx-a-only")) {
        result = { domain, status: "error", mailHost: null, message: "Couldn't run the DNS check from this server." };
      }
      const message = suggestion && result.status !== "valid" ? `${result.message} Did you mean ${suggestion}?` : suggestion ? `${result.message} Check the spelling: did you mean ${suggestion}?` : result.message;
      return { email: parsed.email, ...result, suggestion, message };
    }),
  );
}

export function clearMxCache() {
  cache.clear();
}
