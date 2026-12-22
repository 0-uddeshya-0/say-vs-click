/* The event log. Every event carries the running trial (index and item) and whether the page was visible. */
import type { EventRec } from "./types.ts";

export type Log = (type: string, payload?: unknown) => void;
export interface TrialRef { index: number; item: string }
export interface Logger { events: EventRec[]; log: Log; setTrial(t: TrialRef | null): void }

export function createLogger(d: { events: EventRec[]; now: () => number; date: () => number; onLog: () => void }): Logger {
  const events = d.events;
  let seq = events.length, trial: TrialRef | null = null;
  return {
    events,
    setTrial(t) { trial = t; },
    log(type, payload) {
      events.push({ seq: ++seq, t: d.now(), wall: new Date(d.date()).toISOString(), trial: trial ? trial.index : null, item: trial ? trial.item : null,
        type, visible: document.visibilityState === "visible", payload: payload === undefined ? null : payload });
      d.onLog();
    },
  };
}
