/* Network: start info, posting the finished record with retries, the pagehide beacon. */
/** The version of apps-script.gs that this app writes for. An endpoint that answers with another one stays closed. */
export const API_VERSION = 10;
import { CONFIG } from "./config.ts";

export interface StartInfo { open?: boolean; list?: number; api?: number; error?: string }

/** `?action=start`: the endpoint hands out lists in rotation. Returns null on any failure (the caller then draws a list locally). */
export async function fetchStart(timeoutMs = 8000): Promise<StartInfo | null> {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetch(CONFIG.ENDPOINT_URL + "?action=start", { signal: ctl ? ctl.signal : undefined, redirect: "follow" });
    return (await r.json()) as StartInfo;
  } catch { return null; }
  finally { if (timer) clearTimeout(timer); }
}

/** Sends the finished record, three attempts. It stays in the browser until the server has confirmed it, so that a failed attempt can be repeated. */
export function post(body: string, ok: () => void, fail: () => void, retryMs = 1500, tryNo = 1): void {
  fetch(CONFIG.ENDPOINT_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body, redirect: "follow" })
    .then((r) => r.json()).then((j) => { if (!j || !j.ok) throw new Error("endpoint"); ok(); })
    .catch(() => { if (tryNo < 3) { setTimeout(() => post(body, ok, fail, retryMs, tryNo + 1), retryMs * tryNo); return; } fail(); });
}

export function beacon(body: string): void {
  try { navigator.sendBeacon(CONFIG.ENDPOINT_URL, new Blob([body], { type: "text/plain" })); } catch { /* ignore */ }
}
