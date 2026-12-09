import { z } from "zod";

/**
 * Shared schemas. Everything that crosses the network (request bodies, model
 * output, API responses) is validated with these.
 */

export const MODES = ["telethon", "sdr"] as const;
export const ModeSchema = z.enum(MODES);
export type Mode = z.infer<typeof ModeSchema>;

export const MAX_PASTE_CHARS = 30_000;
export const COLD_EMAIL_WORD_LIMIT = 75;
export const LINKEDIN_NOTE_CHAR_LIMIT = 200;

const short = (max: number) => z.string().trim().max(max);

/* ------------------------------------------------------------------ */
/* Prospect input                                                      */
/* ------------------------------------------------------------------ */

export const ProspectInputSchema = z.object({
  mode: ModeSchema,
  fullName: short(120).min(2, "Please enter the prospect's full name."),
  roleCompany: short(200).default(""),
  university: short(160).optional().default(""),
  gradYear: short(10).optional().default(""),
  subject: short(160).optional().default(""),
  linkedinUrl: short(300).optional().default(""),
  phone: short(40).optional().default(""),
  email: short(160).optional().default(""),
  clue: short(300).optional().default(""),
  // Not capped by zod: the server truncates over-long pastes and says so.
  pastedNotes: z.string().max(500_000, "That paste is enormous (over 500,000 characters). Paste just the profile or notes you need.").optional().default(""),
});
export type ProspectInput = z.infer<typeof ProspectInputSchema>;

/** True when there's something besides the name to anchor searches on. */
export function hasAnchor(p: Pick<ProspectInput, "roleCompany" | "university" | "gradYear" | "linkedinUrl" | "clue" | "pastedNotes">) {
  return [p.roleCompany, p.university, p.gradYear, p.linkedinUrl, p.clue, p.pastedNotes].some((x) => Boolean(x && x.trim()));
}
export type ProspectInputDraft = z.input<typeof ProspectInputSchema>;

/* ------------------------------------------------------------------ */
/* What the model must return                                          */
/* ------------------------------------------------------------------ */

export const CONFIDENCE = ["High", "Medium", "Low"] as const;
export const ConfidenceSchema = z.enum(CONFIDENCE);

/*
 * Forgiving helpers for MODEL output. Models drift on format ("high" vs "High",
 * null for an empty field, 13 facts when asked for up to 12). Rejecting that
 * would trigger a paid repair call, or lose the dossier, over cosmetics, so
 * format is normalised here and only missing CONTENT fails validation.
 */
const caseless = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => {
    if (typeof v !== "string") return v;
    const key = v.trim().toLowerCase().replace(/[\s_-]+/g, " ");
    return values.find((x) => x.toLowerCase() === key) ?? v;
  }, z.enum(values));

const looseString = z
  .string()
  .nullish()
  .transform((v) => (v ?? "").trim());

const cappedArray = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z
    .array(item)
    .nullish()
    .transform((a) => (a ?? []).slice(0, max));

const ModelConfidence = caseless(CONFIDENCE);
export type Confidence = z.infer<typeof ConfidenceSchema>;

const nullableUrl = z
  .string()
  .nullish()
  .transform((v) => (v && v.trim() ? v.trim() : null));

const nullableDate = z
  .string()
  .nullish()
  .transform((v) => (v && v.trim() ? v.trim() : null));

export const HookSchema = z.object({
  type: caseless(["Business Trigger", "Human Hook"] as const),
  headline: z.string().min(1),
  detail: z.string().min(1),
  sourceUrl: nullableUrl,
  sourceTitle: z.string().nullish().transform((v) => v ?? null),
  sourceDate: nullableDate,
});

export const FactSchema = z.object({
  fact: z.string().min(1),
  sourceUrl: z.string().min(1),
  sourceDate: nullableDate,
});

export const InferenceSchema = z.object({
  inference: z.string().min(1),
  basis: z.string().min(1),
});

export const ObjectionSchema = z.object({
  label: z.string().min(1),
  pivot: z.string().min(1),
});

/* v2: public footprint (podcasts, own writing and code, commercial catalysts) */
export const FOOTPRINT_CATEGORIES = ["Podcast & video", "Own writing & code", "Commercial catalyst"] as const;
export const FootprintItemSchema = z.object({
  category: caseless(FOOTPRINT_CATEGORIES),
  title: z.string().min(1),
  detail: looseString,
  sourceUrl: z.string().min(1),
  sourceDate: nullableDate,
});

/* v2: Companies House facts the model found via site: search (fallback when there's no API key) */
export const ModelCorporateSchema = z
  .object({
    companyName: z.string().min(1),
    companyNumber: looseString,
    status: looseString,
    incorporatedOn: looseString,
    city: looseString,
    sicCodes: cappedArray(z.string(), 6),
    sourceUrl: z.string().min(1),
    officerRole: looseString,
    officerAppointedOn: looseString,
    otherDirectorships: cappedArray(z.string(), 8),
    signals: cappedArray(
      z.object({ label: z.string().min(1), detail: looseString, date: nullableDate, sourceUrl: z.string().min(1) }),
      6,
    ),
  })
  .nullish()
  .catch(null);

/* v2: the normalised corporate card, from the API or from verified web results */
export const CorporateFootprintSchema = z.object({
  source: z.enum(["companies-house-api", "web-search"]),
  company: z
    .object({
      name: z.string(),
      number: z.string().nullable(),
      status: z.string().nullable(),
      incorporatedOn: z.string().nullable(),
      city: z.string().nullable(),
      sic: z.array(z.object({ code: z.string(), label: z.string().nullable() })),
      url: z.string().nullable(),
    })
    .nullable(),
  officer: z
    .object({
      name: z.string(),
      role: z.string(),
      appointedOn: z.string().nullable(),
      isPsc: z.boolean(),
      otherActive: z.array(z.object({ company: z.string(), role: z.string(), appointedOn: z.string().nullable() })),
      url: z.string().nullable(),
    })
    .nullable(),
  signals: z.array(
    z.object({
      label: z.string(),
      detail: z.string(),
      date: z.string().nullable(),
      tone: z.enum(["neutral", "watch", "positive"]),
      url: z.string().nullable(),
    }),
  ),
  notes: z.array(z.string()),
  retrievedAt: z.string(),
});
export type CorporateFootprint = z.infer<typeof CorporateFootprintSchema>;

export const TelethonScriptsSchema = z.object({
  opener: z.string().min(1),
  rapportQuestions: z
    .array(z.string().min(1))
    .min(1)
    .transform((a) => a.slice(0, 3)),
  transitionToAsk: z.string().min(1),
});

export const SdrScriptsSchema = z.object({
  coldEmailSubject: z.string().min(1),
  coldEmail: z.string().min(1),
  callOpener: z.string().min(1),
  linkedinNote: z.string().min(1),
});

const ModelBase = z.object({
  name: z.string().min(1),
  currentRole: looseString,
  company: looseString,
  careerStage: looseString.transform((v) => v || "Not sure"),
  identityConfidence: ModelConfidence,
  identityReason: z.string().min(1),
  snapshot: z.string().min(1),
  hooks: z
    .array(HookSchema)
    .min(1)
    .transform((a) => a.slice(0, 5)),
  verifiedFacts: cappedArray(FactSchema, 12),
  inferences: cappedArray(InferenceSchema, 12),
  landmines: z.object({
    sensitivities: cappedArray(z.string(), 8),
    toneAdvice: z.string().min(1),
    askSuggestion: z.string().min(1),
  }),
  // Four are asked for; fewer still work (keys 1–4 only map to pills that exist).
  objections: z
    .array(ObjectionSchema)
    .min(1)
    .transform((a) => a.slice(0, 6)),
  footprint: cappedArray(FootprintItemSchema.catch(null as never), 8).transform((a) => a.filter(Boolean)),
  corporate: ModelCorporateSchema,
});

export const TelethonModelOutputSchema = ModelBase.extend({
  scripts: TelethonScriptsSchema,
});
export const SdrModelOutputSchema = ModelBase.extend({
  scripts: SdrScriptsSchema,
});

export type TelethonModelOutput = z.infer<typeof TelethonModelOutputSchema>;
export type SdrModelOutput = z.infer<typeof SdrModelOutputSchema>;
export type ModelOutput = TelethonModelOutput | SdrModelOutput;

export function modelOutputSchemaFor(mode: Mode) {
  return mode === "telethon" ? TelethonModelOutputSchema : SdrModelOutputSchema;
}

/* ------------------------------------------------------------------ */
/* The dossier the UI renders (model output + server checks)          */
/* ------------------------------------------------------------------ */

export const SourceSchema = z.object({
  url: z.string(),
  title: z.string().nullable(),
  pageAge: z.string().nullable(),
});
export type Source = z.infer<typeof SourceSchema>;

export const BannedHitSchema = z.object({
  field: z.string(),
  phrase: z.string(),
});
export type BannedHit = z.infer<typeof BannedHitSchema>;

export const DossierHookSchema = HookSchema.extend({
  rank: z.number().int(),
  sourceVerified: z.boolean(),
  stale: z.boolean(),
});
export type DossierHook = z.infer<typeof DossierHookSchema>;

export const DossierMetaSchema = z.object({
  mode: ModeSchema,
  generatedAt: z.string(),
  model: z.string(),
  demo: z.boolean(),
  sources: z.array(SourceSchema),
  searchCount: z.number().int(),
  bannedPhrases: z.array(BannedHitSchema),
  truncatedInput: z
    .object({ originalChars: z.number().int(), keptChars: z.number().int() })
    .nullable(),
  downgradedFacts: z.number().int(),
  strippedHookLinks: z.number().int(),
  repaired: z.boolean(),
  emailRegenerated: z.boolean(),
  notes: z.array(z.string()),
  /** v3: free search engines used for this dossier (empty on the Anthropic path). */
  engines: z
    .array(z.object({ engine: z.string(), status: z.enum(["ok", "error", "not-configured"]), results: z.number(), message: z.string() }))
    .default([]),
});
export type DossierMeta = z.infer<typeof DossierMetaSchema>;

/** v3: phone numbers and emails that appeared in public search snippets. */
export const OsintContactSchema = z.object({
  type: z.enum(["phone", "email"]),
  value: z.string(),
  display: z.string(),
  url: z.string(),
  title: z.string(),
  engines: z.array(z.string()),
});
export type OsintContact = z.infer<typeof OsintContactSchema>;

export const DossierFootprintItemSchema = FootprintItemSchema.extend({ stale: z.boolean() });
export type DossierFootprintItem = z.infer<typeof DossierFootprintItemSchema>;

const DossierBase = ModelBase.extend({
  hooks: z.array(DossierHookSchema),
  verifiedFacts: z.array(FactSchema),
  meta: DossierMetaSchema,
  // v2 fields default so dossiers saved by v1 still load.
  footprint: z.array(DossierFootprintItemSchema).default([]),
  corporate: CorporateFootprintSchema.nullable().default(null),
  osintContacts: z.array(OsintContactSchema).default([]),
});

export const DossierSchema = z.discriminatedUnion("mode", [
  DossierBase.extend({ mode: z.literal("telethon"), scripts: TelethonScriptsSchema }),
  DossierBase.extend({ mode: z.literal("sdr"), scripts: SdrScriptsSchema }),
]);
export type Dossier = z.infer<typeof DossierSchema>;
export type TelethonDossier = Extract<Dossier, { mode: "telethon" }>;
export type SdrDossier = Extract<Dossier, { mode: "sdr" }>;

/* ------------------------------------------------------------------ */
/* API contracts                                                       */
/* ------------------------------------------------------------------ */

export const CallerContextSchema = z.object({
  callerName: short(80).optional().default(""),
  /** SDR: what you sell, in one line. Telethon: the fund or campaign you're calling for. */
  offering: short(400).optional().default(""),
});
export type CallerContext = z.infer<typeof CallerContextSchema>;

export const ResearchRequestSchema = z.object({
  prospect: ProspectInputSchema,
  context: CallerContextSchema.optional().default({ callerName: "", offering: "" }),
});

export const ERROR_CODES = [
  "unauthorised",
  "owner_only",
  "rate_limited",
  "bad_request",
  "no_api_key",
  "invalid_key",
  "no_credit",
  "model_not_found",
  "permission_denied",
  "anthropic_rate_limited",
  "overloaded",
  "timeout",
  "refusal",
  "parse_failed",
  "upstream_error",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ApiErrorSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    retryable: z.boolean(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const ResearchResponseSchema = z.union([
  z.object({ ok: z.literal(true), dossier: DossierSchema }),
  ApiErrorSchema,
]);
export type ResearchResponse = z.infer<typeof ResearchResponseSchema>;

/* Debrief */

export const OUTCOMES = [
  "Connected – Positive",
  "Connected – Knockback",
  "Voicemail",
  "No Answer",
] as const;
export const OutcomeSchema = z.enum(OUTCOMES);
export type Outcome = z.infer<typeof OutcomeSchema>;

export const DebriefRequestSchema = z.object({
  mode: ModeSchema,
  outcome: OutcomeSchema,
  notes: z.string().max(6_000).default(""),
  prospect: z.object({
    name: short(120),
    role: short(200).default(""),
    company: short(200).default(""),
    university: short(160).optional().default(""),
    gradYear: short(10).optional().default(""),
  }),
  callerName: short(80).optional().default(""),
});
export type DebriefRequest = z.infer<typeof DebriefRequestSchema>;
export type DebriefRequestDraft = z.input<typeof DebriefRequestSchema>;

export const FollowUpSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("email"), subject: z.string().min(1), body: z.string().min(1) }),
  z.object({ kind: z.literal("voicemail"), script: z.string().min(1), reminder: z.string().min(1) }),
  z.object({ kind: z.literal("reminder"), text: z.string().min(1) }),
]);
export type FollowUp = z.infer<typeof FollowUpSchema>;

export const DebriefResultSchema = z.object({
  crmNotes: z.string().min(1),
  followUp: FollowUpSchema,
  source: z.enum(["ai", "template"]),
  bannedPhrases: z.array(BannedHitSchema).default([]),
});
export type DebriefResult = z.infer<typeof DebriefResultSchema>;

export const DebriefResponseSchema = z.union([
  z.object({ ok: z.literal(true), debrief: DebriefResultSchema }),
  ApiErrorSchema,
]);

/* Status / key test */

/** v3: which services have a server-side key. Booleans only. */
export const ENV_SERVICES = ["anthropic", "gemini", "openai", "tavily", "exa", "brave", "apollo", "prospeo", "hunter", "lusha", "companiesHouse"] as const;
export const EnvFlagsSchema = z.object(Object.fromEntries(ENV_SERVICES.map((s) => [s, z.boolean().default(false)])) as Record<(typeof ENV_SERVICES)[number], z.ZodDefault<z.ZodBoolean>>);
export type EnvFlags = z.infer<typeof EnvFlagsSchema>;
export const DeploymentSchema = z.enum(["production", "preview", "development"]).nullable().optional().catch(null);
export type Deployment = z.infer<typeof DeploymentSchema>;

/** "owner" (signed in) or "public" (anyone with the link). */
export const AccessSchema = z.enum(["owner", "public"]).optional().catch(undefined);

export const EnvStatusResponseSchema = z.union([z.object({ ok: z.literal(true), env: EnvFlagsSchema, provider: z.enum(["anthropic", "gemini", "openai"]).nullable(), deployment: DeploymentSchema, access: AccessSchema }), ApiErrorSchema]);

export const StatusResponseSchema = z.object({
  ok: z.literal(true),
  hasServerKey: z.boolean(),
  hasServerCompaniesHouseKey: z.boolean().optional().default(false),
  hasServerGemini: z.boolean().optional().default(false),
  hasServerOpenAI: z.boolean().optional().default(false),
  serverProvider: z.string().nullable().optional().default(null),
  serverSearch: z.array(z.string()).optional().default([]),
  serverDatabases: z.array(z.string()).optional().default([]),
  env: EnvFlagsSchema.optional(),
  deployment: DeploymentSchema,
  access: AccessSchema,
  serverModel: z.string(),
});
/** /api/status as the client reads it: success, or a typed error (e.g. a wrong passcode). */
export const StatusOrErrorSchema = z.union([StatusResponseSchema, ApiErrorSchema]);


export const TestKeyResponseSchema = z.union([
  z.object({ ok: z.literal(true), model: z.string(), message: z.string() }),
  ApiErrorSchema,
]);
