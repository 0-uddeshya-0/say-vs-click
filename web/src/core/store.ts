/* localStorage access that never throws (private mode, quota) and the namespaced keys of this study version. */
import { ITEMS_VERSION } from "./items.ts";
import { LISTS } from "./design.ts";
import { drawOpenOrder } from "./questionnaire.ts";
import type { Session } from "./types.ts";
import { CONFIG } from "./config.ts";

export const SESSION_KEY = "svc3_session";
export const progressKey = (id: string): string => "svc3_progress_" + id;
export const finalKey = (id: string): string => "svc3_final_" + id;   // the finished record, kept until the server has confirmed it

/** A review run (?preview) keeps its progress under its own keys, so that it never touches a participant's session in the same browser. */
let ns = "";
export function setNamespace(prefix: string): void { ns = prefix; }

const ls = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export function getRaw(key: string): string | null { try { return ls()?.getItem(ns + key) ?? null; } catch { return null; } }
export function setRaw(key: string, v: string): boolean { try { ls()?.setItem(ns + key, v); return true; } catch { return false; } }
export function remove(key: string): void { try { ls()?.removeItem(ns + key); } catch { /* ignore */ } }
export function readJson<T>(key: string): T | null { try { return JSON.parse(getRaw(key) || "null") as T | null; } catch { return null; } }
export function writeJson(key: string, v: unknown): boolean { return setRaw(key, JSON.stringify(v)); }

/** `?src=` channel: prolific, public or empty. Anything else is stored as empty. */
export function normSrc(v: string | null): Session["src"] {
  const s = (v || "").trim().toLowerCase();
  return s === "prolific" || s === "public" ? s : "";
}

export function newSession(qs: URLSearchParams, rnd: () => number, nowMs: number): Session {
  const n = qs.has("list") ? parseInt(qs.get("list") || "", 10) : NaN;
  const seed = Math.floor(rnd() * 2147483647);
  const g = globalThis.crypto;
  return {
    session_id: g && g.randomUUID ? g.randomUUID() : String(Date.now()) + rnd().toString(16).slice(2),
    list: Number.isFinite(n) ? ((n % LISTS) + LISTS) % LISTS : null,   // null = assigned at start
    items_version: ITEMS_VERSION, sv: CONFIG.STUDY_VERSION, seed, src: normSrc(qs.get("src")), started_at: new Date(nowMs).toISOString(), done: false, saved: false,
    started: false, starts: {}, qorder: drawOpenOrder(seed),
  };
}
