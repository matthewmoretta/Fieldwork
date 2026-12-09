import type { CallerContext, Dossier, ErrorCode, FollowUp, Mode, Outcome, ProspectInput } from "@/lib/schema";
import type { OverseerResult } from "@/lib/overseer";

export type AiProvider = "anthropic" | "gemini" | "openai";

export type DbStatusLine = { source: string; status: "ok" | "no-match" | "not-configured" | "error" | "skipped"; message: string; found: number };

/** v3: the Overseer's last answer for this prospect (saved so database credits aren't spent twice). */
export type Enrichment = { result: OverseerResult; databases: DbStatusLine[]; usedDatabases: boolean; at: string; demo?: boolean };

export const STATUSES = ["Queued", "Researching", "Ready", "Failed", "Called", "Booked", "Skip"] as const;
export type Status = (typeof STATUSES)[number];

export type CallLog = {
  id: string;
  at: string; // ISO
  outcome: Outcome;
  notes: string;
  crmNotes: string;
  followUp: FollowUp | null;
  debriefSource: "ai" | "template";
};

export type ProspectRecord = {
  id: string;
  mode: Mode;
  input: ProspectInput;
  context: CallerContext;
  status: Status;
  dossier: Dossier | null;
  error: { code: ErrorCode | "client_error"; message: string } | null;
  createdAt: string;
  updatedAt: string;
  source: "single" | "batch";
  attempts: number;
  calls: CallLog[];
  /** Scripts edited in place, keyed by script field. */
  edits: Record<string, string>;
  /** v3: Overseer result (optional: older records don't have one). */
  enrichment?: Enrichment | null;
};

export type Theme = "light" | "dark";

export type Settings = {
  apiKey: string;
  model: string;
  /** null = automatic (on when no key is found anywhere). */
  demo: boolean | null;
  theme: Theme | null;
  callerName: string;
  offering: Record<Mode, string>;
  /** v2: optional free Companies House API key. */
  companiesHouseKey: string;
  /** v3: AI engine. null = automatic (first provider with a key). */
  aiProvider: AiProvider | null;
  geminiKey: string;
  geminiModel: string;
  openaiBase: string;
  openaiKey: string;
  openaiModel: string;
  /** v3: free web search keys. */
  tavilyKey: string;
  exaKey: string;
  braveKey: string;
  /** v3: B2B contact databases. */
  apolloKey: string;
  prospeoKey: string;
  hunterKey: string;
  lushaKey: string;
  /** Query the databases automatically for every new dossier (spends their credits). */
  autoEnrich: boolean;
};

export type QueueState = {
  ids: string[];
  state: "idle" | "running" | "paused";
};

export const DEFAULT_SETTINGS: Settings = {
  apiKey: "",
  model: "",
  demo: null,
  theme: null,
  callerName: "",
  offering: { telethon: "", sdr: "" },
  companiesHouseKey: "",
  aiProvider: null,
  geminiKey: "",
  geminiModel: "",
  openaiBase: "",
  openaiKey: "",
  openaiModel: "",
  tavilyKey: "",
  exaKey: "",
  braveKey: "",
  apolloKey: "",
  prospeoKey: "",
  hunterKey: "",
  lushaKey: "",
  autoEnrich: false,
};
