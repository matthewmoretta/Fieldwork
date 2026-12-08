import type { ProspectRecord, QueueState, Settings } from "./types";
import { DEFAULT_SETTINGS, STATUSES } from "./types";
import { DossierSchema } from "@/lib/schema";

/**
 * Versioned localStorage persistence. Everything lives only in this browser.
 *
 * Each payload is wrapped as { version, data }. When the shape changes, bump
 * the version and add a step to `migrateRecords` so old data keeps loading.
 */

export const RECORDS_KEY = "fieldwork.records";
export const SETTINGS_KEY = "fieldwork.settings";
export const QUEUE_KEY = "fieldwork.queue";
export const PASSCODE_KEY = "fieldwork.passcode";
export const CURRENT_VERSION = 2;

type Envelope = { version: number; data: unknown };

function safeGet(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function safeSet(storage: Storage | undefined, key: string, value: string) {
  try {
    storage?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function safeRemove(storage: Storage | undefined, key: string) {
  try {
    storage?.removeItem(key);
  } catch {
    /* ignore */
  }
}

const ls = () => (typeof window === "undefined" ? undefined : window.localStorage);
const ss = () => (typeof window === "undefined" ? undefined : window.sessionStorage);

/**
 * Migrations:
 *  v0 (unversioned array of records, pre-release) → v1: wrap in envelope
 *  v1 → v2: add `attempts` and `edits` to every record
 */
export function migrateRecords(raw: unknown): ProspectRecord[] {
  let version = 0;
  let data: unknown = raw;
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "version" in raw) {
    version = Number((raw as Envelope).version) || 0;
    data = (raw as Envelope).data;
  }
  if (!Array.isArray(data)) return [];
  let records = data as Record<string, unknown>[];

  if (version < 2) {
    records = records.map((r) => ({
      attempts: 0,
      edits: {},
      calls: [],
      context: { callerName: "", offering: "" },
      ...r,
    }));
  }

  // Defensive clean-up for anything malformed.
  return records
    .filter((r) => r && typeof r === "object" && typeof r.id === "string" && r.input && typeof r.input === "object")
    .map((r) => {
      const rec = r as unknown as ProspectRecord;
      // A saved dossier that no longer matches the schema would crash the page: drop it and ask for a re-run.
      if (rec.dossier && !DossierSchema.safeParse(rec.dossier).success) {
        return {
          ...rec,
          dossier: null,
          status: "Failed" as const,
          error: { code: "client_error" as const, message: "This saved dossier couldn't be read (it was made by an older version). Research again to refresh it." },
          calls: Array.isArray(rec.calls) ? rec.calls : [],
          edits: {},
        };
      }
      return {
        ...rec,
        status: (STATUSES as readonly string[]).includes(rec.status) ? rec.status : "Queued",
        calls: Array.isArray(rec.calls) ? rec.calls : [],
        edits: rec.edits && typeof rec.edits === "object" ? rec.edits : {},
      };
    });
}

export function loadRecords(): ProspectRecord[] {
  const raw = safeGet(ls(), RECORDS_KEY);
  if (!raw) return [];
  try {
    return migrateRecords(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveRecords(records: ProspectRecord[]) {
  return safeSet(ls(), RECORDS_KEY, JSON.stringify({ version: CURRENT_VERSION, data: records }));
}

export function loadSettings(): Settings {
  const raw = safeGet(ls(), SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Envelope;
    const data = (parsed?.data ?? {}) as Partial<Settings>;
    return {
      ...DEFAULT_SETTINGS,
      ...data,
      offering: { ...DEFAULT_SETTINGS.offering, ...(data.offering ?? {}) },
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings) {
  return safeSet(ls(), SETTINGS_KEY, JSON.stringify({ version: 1, data: settings }));
}

export function loadQueue(): QueueState {
  const raw = safeGet(ls(), QUEUE_KEY);
  if (!raw) return { ids: [], state: "idle" };
  try {
    const data = (JSON.parse(raw) as Envelope).data as QueueState;
    return { ids: Array.isArray(data.ids) ? data.ids : [], state: data.state ?? "idle" };
  } catch {
    return { ids: [], state: "idle" };
  }
}

export function saveQueue(q: QueueState) {
  return safeSet(ls(), QUEUE_KEY, JSON.stringify({ version: 1, data: q }));
}

export function loadPasscode(): string {
  return safeGet(ss(), PASSCODE_KEY) ?? "";
}
export function savePasscode(p: string) {
  safeSet(ss(), PASSCODE_KEY, p);
}
export function clearPasscode() {
  safeRemove(ss(), PASSCODE_KEY);
}

/** "Clear all data": records, queue and call logs. Keeps Settings (API key) unless asked. */
export function clearAllData(includeSettings: boolean) {
  safeRemove(ls(), RECORDS_KEY);
  safeRemove(ls(), QUEUE_KEY);
  if (includeSettings) safeRemove(ls(), SETTINGS_KEY);
}
