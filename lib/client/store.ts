"use client";

import { useSyncExternalStore } from "react";
import type { Mode, ProspectInput, CallerContext, Dossier } from "@/lib/schema";
import type { CallLog, ProspectRecord, QueueState, Settings, Status } from "./types";
import { DEFAULT_SETTINGS } from "./types";
import * as persist from "./persist";

/**
 * A tiny global store (no library). Components read it with `useStore`, and
 * long-running work (the Power Hour runner) reads the latest state with
 * `getState()` so it never acts on a stale copy.
 */

export type ServerStatus = {
  hasServerKey: boolean;
  serverModel: string;
  hasServerCompaniesHouseKey?: boolean;
  hasServerGemini?: boolean;
  hasServerOpenAI?: boolean;
  serverProvider?: string | null;
  serverSearch?: string[];
  serverDatabases?: string[];
};

export type AppState = {
  hydrated: boolean;
  unlocked: boolean;
  passcode: string;
  mode: Mode;
  records: ProspectRecord[];
  settings: Settings;
  queue: QueueState;
  activeId: string | null;
  serverStatus: ServerStatus | null;
  passcodeNotice: "missing-prod" | "off-dev" | null;
  resumedRun: boolean;
  storageFull: boolean;
};

const initial: AppState = {
  hydrated: false,
  unlocked: false,
  passcode: "",
  mode: "telethon",
  records: [],
  settings: DEFAULT_SETTINGS,
  queue: { ids: [], state: "idle" },
  activeId: null,
  serverStatus: null,
  passcodeNotice: null,
  resumedRun: false,
  storageFull: false,
};

let state: AppState = initial;
const listeners = new Set<() => void>();

export function getState() {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const next = typeof patch === "function" ? patch(state) : patch;
  const prev = state;
  state = { ...state, ...next };
  if (state.records !== prev.records) {
    const ok = persist.saveRecords(state.records);
    if (ok === state.storageFull) state = { ...state, storageFull: !ok };
  }
  if (state.settings !== prev.settings) persist.saveSettings(state.settings);
  if (state.queue !== prev.queue) persist.saveQueue(state.queue);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(initial),
  );
}

/* ------------------------------- hydration ------------------------------- */

export function hydrate() {
  if (state.hydrated) return;
  const records = persist.loadRecords();
  const queue = persist.loadQueue();
  // Anything that was mid-research when the page closed goes back to Queued.
  const wasRunning = queue.state === "running";
  const fixed = records.map((r) => (r.status === "Researching" ? { ...r, status: "Queued" as Status } : r));
  const settings = persist.loadSettings();
  const lastMode = fixed[0]?.mode;
  state = {
    ...state,
    hydrated: true,
    records: fixed,
    settings,
    queue: { ids: queue.ids.filter((id) => fixed.some((r) => r.id === id)), state: queue.state },
    passcode: persist.loadPasscode(),
    mode: lastMode ?? "telethon",
    activeId: fixed[0]?.id ?? null,
    resumedRun: wasRunning,
  };
  listeners.forEach((l) => l());
}

/* -------------------------------- helpers -------------------------------- */

export function newId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Is there a usable AI key for the provider that will actually be used? */
export function aiConfigured(s: AppState = state): boolean {
  const st = s.settings;
  const has = {
    anthropic: Boolean(st.apiKey || s.serverStatus?.hasServerKey),
    gemini: Boolean(st.geminiKey || s.serverStatus?.hasServerGemini),
    openai: Boolean(st.openaiKey || s.serverStatus?.hasServerOpenAI),
  };
  return st.aiProvider ? has[st.aiProvider] : has.anthropic || has.gemini || has.openai;
}

export function isDemo(s: AppState = state) {
  if (s.settings.demo !== null) return s.settings.demo;
  return !aiConfigured(s);
}

export function dbConfigured(s: AppState = state): string[] {
  const st = s.settings;
  const local = [st.apolloKey && "Apollo", st.prospeoKey && "Prospeo", st.hunterKey && "Hunter", st.lushaKey && "Lusha"].filter(Boolean) as string[];
  return [...new Set([...local, ...(s.serverStatus?.serverDatabases ?? [])])];
}

export function activeRecord(s: AppState = state) {
  return s.records.find((r) => r.id === s.activeId) ?? null;
}

export function createRecord(input: ProspectInput, context: CallerContext, source: "single" | "batch"): ProspectRecord {
  const now = new Date().toISOString();
  return {
    id: newId(),
    mode: input.mode,
    input,
    context,
    status: "Queued",
    dossier: null,
    error: null,
    createdAt: now,
    updatedAt: now,
    source,
    attempts: 0,
    calls: [],
    edits: {},
  };
}

export function addRecords(records: ProspectRecord[]) {
  setState((s) => ({ records: [...records, ...s.records] }));
}

export function updateRecord(id: string, patch: Partial<ProspectRecord> | ((r: ProspectRecord) => Partial<ProspectRecord>)) {
  setState((s) => ({
    records: s.records.map((r) => {
      if (r.id !== id) return r;
      const p = typeof patch === "function" ? patch(r) : patch;
      return { ...r, ...p, updatedAt: new Date().toISOString() };
    }),
  }));
}

export function setStatus(id: string, status: Status) {
  updateRecord(id, { status });
}

export function setDossier(id: string, dossier: Dossier) {
  updateRecord(id, { dossier, status: "Ready", error: null, edits: {} });
}

export function deleteRecord(id: string) {
  setState((s) => ({
    records: s.records.filter((r) => r.id !== id),
    queue: { ...s.queue, ids: s.queue.ids.filter((q) => q !== id) },
    activeId: s.activeId === id ? null : s.activeId,
  }));
}

export function addCallLog(id: string, log: CallLog, status: Status) {
  updateRecord(id, (r) => ({ calls: [log, ...r.calls], status }));
}

export function updateSettings(patch: Partial<Settings>) {
  setState((s) => ({ settings: { ...s.settings, ...patch } }));
}

export function setMode(mode: Mode) {
  setState({ mode });
}

export function setActive(id: string | null) {
  setState({ activeId: id });
}

export function clearEverything(includeSettings: boolean) {
  persist.clearAllData(includeSettings);
  setState((s) => ({
    records: [],
    queue: { ids: [], state: "idle" },
    activeId: null,
    settings: includeSettings ? { ...DEFAULT_SETTINGS } : s.settings,
  }));
}

export function lock() {
  persist.clearPasscode();
  // A running Power Hour pauses while locked and resumes on unlock.
  setState((s) => {
    const wasRunning = s.queue.state === "running";
    return {
      unlocked: false,
      passcode: "",
      queue: wasRunning ? { ...s.queue, state: "paused" } : s.queue,
      resumedRun: wasRunning || s.resumedRun,
    };
  });
}

export function unlock(passcode: string, serverStatus: ServerStatus) {
  persist.savePasscode(passcode);
  setState({ unlocked: true, passcode, serverStatus });
}

/** The ordered list the "Next prospect →" button walks through. */
export function workList(s: AppState = state): ProspectRecord[] {
  const queued = s.queue.ids.map((id) => s.records.find((r) => r.id === id)).filter(Boolean) as ProspectRecord[];
  return queued.length ? queued : s.records.filter((r) => r.mode === s.mode);
}

export function nextProspectId(s: AppState = state): string | null {
  const list = workList(s);
  if (!list.length) return null;
  const idx = list.findIndex((r) => r.id === s.activeId);
  // Prefer the next one that's ready to call; otherwise just the next one.
  for (let i = 1; i <= list.length; i++) {
    const cand = list[(idx + i) % list.length]!;
    if (cand.status === "Ready") return cand.id;
  }
  return list[(idx + 1) % list.length]!.id;
}
