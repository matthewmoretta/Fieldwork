"use client";

import type { ProspectRecord } from "./types";
import { getState, setState, updateRecord } from "./store";
import { research } from "./api";

/**
 * Power Hour runner: processes the queue one prospect at a time from the
 * browser (one API call each, so each stays inside the 60s server limit).
 * Each prospect gets one automatic retry. State lives in the store, which is
 * saved to localStorage, so a refresh can pick up where it left off.
 */

const NO_RETRY = new Set(["unauthorised", "owner_only", "no_api_key", "invalid_key", "no_credit", "model_not_found", "permission_denied", "bad_request"]);

let loopActive = false;
const inFlight = new Set<string>();
let controller: AbortController | null = null;

export async function researchRecord(id: string, opts: { retry: boolean; signal?: AbortSignal }): Promise<"ok" | "failed" | "cancelled"> {
  const rec = getState().records.find((r) => r.id === id);
  if (!rec) return "failed";
  // Already being researched (double-click, or the queue got there first): don't start a second call.
  if (inFlight.has(id)) return "cancelled";
  inFlight.add(id);
  try {
    return await attemptResearch(id, rec, opts);
  } catch {
    // Anything unexpected must never leave the prospect stuck on "Researching".
    updateRecord(id, { status: "Failed", error: { code: "client_error", message: "Something went wrong in the browser. Try again." } });
    return "failed";
  } finally {
    inFlight.delete(id);
  }
}

async function attemptResearch(id: string, rec: ProspectRecord, opts: { retry: boolean; signal?: AbortSignal }): Promise<"ok" | "failed" | "cancelled"> {
  const maxAttempts = opts.retry ? 2 : 1;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    updateRecord(id, (r) => ({ status: "Researching", error: null, attempts: r.attempts + 1 }));
    const res = await research(rec.input, rec.context, opts.signal);
    if (res.ok) {
      updateRecord(id, { status: "Ready", dossier: res.value, error: null, edits: {}, enrichment: null });
      return "ok";
    }
    if (opts.signal?.aborted) {
      updateRecord(id, { status: "Queued", error: null });
      return "cancelled";
    }
    const canRetry = attempt < maxAttempts && !NO_RETRY.has(res.error.code);
    if (!canRetry) {
      updateRecord(id, { status: "Failed", error: { code: res.error.code, message: res.error.message } });
      return "failed";
    }
  }
  return "failed";
}

function nextQueued(): ProspectRecord | undefined {
  const s = getState();
  for (const id of s.queue.ids) {
    const r = s.records.find((x) => x.id === id);
    if (r && r.status === "Queued") return r;
  }
  return undefined;
}

export async function startRun() {
  setState((s) => ({ queue: { ...s.queue, state: "running" }, resumedRun: false }));
  if (loopActive) return;
  loopActive = true;
  try {
    while (getState().queue.state === "running") {
      const next = nextQueued();
      if (!next) {
        setState((s) => ({ queue: { ...s.queue, state: "idle" } }));
        break;
      }
      // Open the first result as soon as it's ready, so the caller can start.
      controller = new AbortController();
      const outcome = await researchRecord(next.id, { retry: true, signal: controller.signal });
      controller = null;
      const s = getState();
      if (outcome === "ok" && (!s.activeId || !s.records.some((r) => r.id === s.activeId && r.dossier))) {
        setState({ activeId: next.id });
      }
    }
  } finally {
    loopActive = false;
    controller = null;
  }
}

/** Pause: the prospect being researched finishes; nothing new starts. */
export function pauseRun() {
  setState((s) => ({ queue: { ...s.queue, state: "paused" } }));
}

/** Cancel: stops straight away. The in-flight prospect goes back to Queued. */
export function cancelRun() {
  setState((s) => ({ queue: { ...s.queue, state: "idle" } }));
  controller?.abort();
}

export function isLoopActive() {
  return loopActive;
}

export function isInFlight(id: string) {
  return inFlight.has(id);
}
