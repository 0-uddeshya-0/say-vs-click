/* Interaction context: pointer, device, viewport, zoom, connectivity, errors, scroll, selection, copy, context menu.
 * Everything here only adds events; what is recorded is described to participants on the consent page. Text itself is never recorded. */
import { areaOf, listen, mm, type Off } from "./dom.ts";
import type { Log } from "./logger.ts";

export interface Context {
  /** How an element was activated: touch, mouse, pen or keyboard. */
  via(e?: { type?: string; detail?: number } | null): string;
  deviceInfo(): Record<string, unknown>;
  /** Per-trial counters of selection and context-menu events. */
  resetTrial(): void;
  /** The link handler logs its own context menu; the document-level one must skip that event. */
  markLinkMenu(e: unknown): void;
  dispose(): void;
}

export function installContext(d: { log: Log; hasTrial: () => boolean; onScroll: (pct: number) => void }): Context {
  const offs: Off[] = [], log = d.log;
  let lastPointer: string | null = null, selN = 0, ctxN = 0, selTotal = 0, copyN = 0, vpN = 0, zoomN = 0, errN = 0, netN = 0;
  const linkMenus = new WeakSet<object>();
  const via = (e?: { type?: string; detail?: number } | null): string =>
    (e && e.type === "click" && e.detail === 0) || (e && typeof e.type === "string" && e.type.indexOf("key") === 0) ? "keyboard" : (lastPointer || "unknown");

  function deviceInfo() {
    const vv = window.visualViewport;
    return { touch_points: navigator.maxTouchPoints || 0, pointer_coarse: mm("(pointer: coarse)"), hover: mm("(hover: hover)"), dpr: window.devicePixelRatio || 1,
      vw: innerWidth, vh: innerHeight, sw: screen.width, sh: screen.height, orient: innerWidth >= innerHeight ? "landscape" : "portrait",
      zoom: vv ? Math.round(vv.scale * 100) / 100 : 1, standalone: mm("(display-mode: standalone)") };
  }

  offs.push(listen(document, "pointerdown", (e) => { lastPointer = e.pointerType || null; }, true));

  let vpTimer: ReturnType<typeof setTimeout> | undefined, vpLast = { w: innerWidth, o: innerWidth >= innerHeight };
  let zoomTimer: ReturnType<typeof setTimeout> | undefined, zoomLast = 1;
  const vpCheck = () => {
    const o = innerWidth >= innerHeight;
    if ((o !== vpLast.o || Math.abs(innerWidth - vpLast.w) >= 20) && vpN++ < 30) log("viewport", { w: innerWidth, h: innerHeight, orient: o ? "landscape" : "portrait" });
    vpLast = { w: innerWidth, o };
  };
  const vpSoon = () => { clearTimeout(vpTimer); vpTimer = setTimeout(vpCheck, 400); };
  offs.push(listen(window, "resize", vpSoon), listen(window, "orientationchange", vpSoon));
  const vv = window.visualViewport;
  if (vv) offs.push(listen(vv, "resize", () => {
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(() => { const z = Math.round(vv.scale * 100) / 100; if (Math.abs(z - zoomLast) >= 0.05) { zoomLast = z; if (zoomN++ < 30) log("zoom", { scale: z }); } }, 400);
  }));
  offs.push(listen(window, "online", () => { if (netN++ < 20) log("connectivity", { online: true }); }),
    listen(window, "offline", () => { if (netN++ < 20) log("connectivity", { online: false }); }));
  offs.push(listen(window, "pageshow", (e) => { if (e.persisted) log("pageshow", { persisted: true }); }));

  const logErr = (kind: string, msg: unknown, src?: string | null) => {
    if (errN++ < 10) log("client_error", { kind, message: String(msg || "").replace(/[a-z-]+:\/\/\S+/gi, "[url]").slice(0, 200), src: src || null });
  };
  offs.push(listen(window, "error", (e) => {
    const f: string = e.filename || "";
    if (f && f.indexOf(location.origin) !== 0) return;   // errors of browser extensions and other foreign scripts are not recorded
    logErr("error", e.message, f.split("?")[0].split("#")[0].split("/").pop() + ":" + (e.lineno || ""));
  }));
  offs.push(listen(window, "unhandledrejection", (e) => logErr("rejection", e.reason && e.reason.message ? e.reason.message : e.reason)));
  offs.push(listen(window, "scroll", () => {
    if (!d.hasTrial()) return;
    const h = document.documentElement.scrollHeight - innerHeight;
    if (h > 0) d.onScroll(Math.round(100 * window.scrollY / h));
  }, { passive: true }));
  // the trial page scrolls inside its own container, not the window: scroll events do not bubble, so they are caught on the way down
  offs.push(listen(document, "scroll", (e) => {
    if (!d.hasTrial()) return;
    const el = e.target as { scrollHeight?: number; clientHeight?: number; scrollTop?: number } | null;
    if (!el || el === (document as unknown) || !el.scrollHeight) return;
    const h = el.scrollHeight - (el.clientHeight || 0);
    if (h > 0) d.onScroll(Math.min(100, Math.round(100 * (el.scrollTop || 0) / h)));
  }, { passive: true, capture: true }));

  // selecting, copying and context menus: where and how much, never the text itself
  let selTimer: ReturnType<typeof setTimeout> | undefined;
  offs.push(listen(document, "selectionchange", () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(() => {
      const g = document.getSelection(); if (!g || g.isCollapsed) return;
      const n = g.toString().trim().length;
      if (n < 3 || selN >= 8 || selTotal >= 60) return;
      selN++; selTotal++; log("text_select", { area: areaOf(g.anchorNode), chars: n });
    }, 700);
  }));
  offs.push(listen(document, "copy", () => {
    if (copyN++ >= 30) return;
    const g = document.getSelection(); log("copy", { area: g ? areaOf(g.anchorNode) : null, chars: g ? g.toString().length : 0 });
  }));
  offs.push(listen(document, "contextmenu", (e) => {
    if (linkMenus.has(e)) return;
    if (ctxN++ < 12) log("contextmenu", { area: areaOf(e.target), via: via(e) });
  }));

  return {
    via, deviceInfo,
    resetTrial() { selN = 0; ctxN = 0; },
    markLinkMenu(e) {
      if (!e || typeof e !== "object") return;
      linkMenus.add(e);
      const native = (e as { nativeEvent?: object }).nativeEvent; if (native) linkMenus.add(native);
    },
    dispose() { offs.forEach((f) => f()); offs.length = 0; clearTimeout(vpTimer); clearTimeout(zoomTimer); clearTimeout(selTimer); },
  };
}
