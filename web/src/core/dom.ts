/* Small DOM helpers shared by the listeners. */
export type Off = () => void;

export function listen(target: EventTarget | null | undefined, type: string, fn: (e: any) => void, opts?: boolean | AddEventListenerOptions): Off {
  if (!target) return () => {};
  target.addEventListener(type, fn, opts);
  return () => target.removeEventListener(type, fn, opts);
}

/** The page counts as attended while it is visible and the window has focus. */
export const isActive = (): boolean => document.visibilityState === "visible" && document.hasFocus();
export const isAway = (): boolean => !isActive();

export function mm(q: string): boolean | null { try { return matchMedia(q).matches; } catch { return null; } }

/** Where on the page a node sits, from the nearest data-area attribute set by the UI. */
export function areaOf(node: Node | null | undefined): string | null {
  const n = node as (Node & { parentElement?: Element | null; closest?: (s: string) => Element | null }) | null | undefined;
  const el = n && (n.nodeType === 1 ? (n as unknown as Element) : (n.parentElement ?? null));
  if (!el || !el.closest) return null;
  const a = el.closest("[data-area]");
  return a ? a.getAttribute("data-area") || "other" : "other";
}
