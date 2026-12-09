import "server-only";

/**
 * One place that knows every server-side key Fieldwork can use, and the
 * alternative names people commonly give them in Vercel.
 *
 * Values are cleaned (surrounding quotes, whitespace and stray newlines from
 * copy-pasting into the Vercel dashboard are removed) but NEVER returned to the
 * browser: `envFlags()` reports only true/false per service.
 */

export const SERVICES = ["anthropic", "gemini", "openai", "tavily", "exa", "brave", "apollo", "prospeo", "hunter", "lusha", "companiesHouse"] as const;
export type Service = (typeof SERVICES)[number];

/** First name listed is the documented one; the rest are accepted aliases. */
export const ENV_NAMES: Record<Service, string[]> = {
  anthropic: ["ANTHROPIC_API_KEY"],
  gemini: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
  openai: ["OPENAI_COMPAT_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"],
  tavily: ["TAVILY_API_KEY"],
  exa: ["EXA_API_KEY"],
  brave: ["BRAVE_SEARCH_API_KEY", "BRAVE_API_KEY"],
  apollo: ["APOLLO_API_KEY"],
  prospeo: ["PROSPEO_API_KEY"],
  hunter: ["HUNTER_API_KEY"],
  lusha: ["LUSHA_API_KEY"],
  companiesHouse: ["COMPANIES_HOUSE_API_KEY"],
};

/** Strips whitespace, newlines and wrapping quotes that sneak in when pasting into a dashboard. */
export function cleanSecret(raw: string | undefined | null): string {
  if (!raw) return "";
  let v = raw.replace(/[\r\n\t]/g, "").trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1).trim();
  return v;
}

export function envValue(name: string): string {
  return cleanSecret(process.env[name]);
}

/** The server's key for a service, or "" if none of its names is set. */
export function envKey(service: Service): string {
  for (const name of ENV_NAMES[service]) {
    const v = envValue(name);
    if (v) return v;
  }
  return "";
}

/** Which env name supplied the OpenAI-compatible key: used to pick the right default base URL. */
export function openaiEnvSource(): "OPENAI_COMPAT_API_KEY" | "GROQ_API_KEY" | "OPENROUTER_API_KEY" | null {
  for (const name of ENV_NAMES.openai) if (envValue(name)) return name as "OPENAI_COMPAT_API_KEY" | "GROQ_API_KEY" | "OPENROUTER_API_KEY";
  return null;
}

/** Browser header first, then the environment. Headers are cleaned the same way. */
export function keyFrom(req: Request, header: string, service: Service): string {
  return cleanSecret(req.headers.get(header)) || envKey(service);
}

export type EnvFlags = Record<Service, boolean>;

/** What a visitor may use: public visitors never get the owner's Claude key or the contact databases. */
export function flagsFor(access: "owner" | "public"): EnvFlags {
  const f = envFlags();
  if (access === "owner") return f;
  return { ...f, anthropic: false, apollo: false, prospeo: false, hunter: false, lusha: false };
}

export function providerFor(access: "owner" | "public") {
  const p = envProvider();
  return access === "public" && p === "anthropic" ? null : p;
}

/** Booleans only: whether a key exists on the server. Never the key, a prefix or a length. */
export function envFlags(): EnvFlags {
  return Object.fromEntries(SERVICES.map((s) => [s, Boolean(envKey(s))])) as EnvFlags;
}

export type Deployment = "production" | "preview" | "development" | null;
/** Which Vercel environment this server is (VERCEL_ENV). Not a secret; it tells the UI which scope a key must be set for. */
export function deploymentEnv(): Deployment {
  const v = envValue("VERCEL_ENV").toLowerCase();
  return v === "production" || v === "preview" || v === "development" ? v : null;
}

const PROVIDERS = ["anthropic", "gemini", "openai"] as const;
/** AI_PROVIDER, if it names a real provider (case-insensitive); otherwise null. */
export function envProvider(): (typeof PROVIDERS)[number] | null {
  const v = envValue("AI_PROVIDER").toLowerCase();
  const alias: Record<string, (typeof PROVIDERS)[number]> = { google: "gemini", groq: "openai", openrouter: "openai", claude: "anthropic" };
  const p = alias[v] ?? v;
  return (PROVIDERS as readonly string[]).includes(p) ? (p as (typeof PROVIDERS)[number]) : null;
}
