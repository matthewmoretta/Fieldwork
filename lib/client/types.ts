import type { CallerContext, Dossier, ErrorCode, FollowUp, Mode, Outcome, ProspectInput } from "@/lib/schema";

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
};
