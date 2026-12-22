/* Time on screen per part of the trial page, counted while the page is visible and focused and a trial is running.
 * The UI registers elements with observeArea(name, el) and removes them with observeArea(name, null). */
import { isActive } from "./dom.ts";

export type AreaName = "question" | "answer" | "sources" | "trace" | "rating" | "decision";
const NAMES: AreaName[] = ["question", "answer", "sources", "trace", "rating", "decision"];

export interface Exposure {
  observe(name: AreaName, el: Element | null): void;
  /** The scroll container that clips the content areas. The dock areas (rating, decision) are always measured against the viewport. */
  setRoot(el: Element | null): void;
  begin(): void;
  tick(): void;
  end(): { view_ms: Record<string, number>; first_seen_ms: Record<string, number> };
  dispose(): void;
}

export function createExposure(now: () => number): Exposure {
  const vis: Record<string, boolean> = {}, ms: Record<string, number> = {}, first: Record<string, number> = {};
  const els: Partial<Record<AreaName, Element>> = {};
  let running = false, active = false, last = 0, t0 = 0, rootEl: Element | null = null;
  const nameOf = new Map<Element, AreaName>(), viaObs = new Map<Element, IntersectionObserver>();
  let obsContent: IntersectionObserver | null = null, obsDock: IntersectionObserver | null = null;
  const isDock = (n: AreaName) => n === "rating" || n === "decision";

  function tick() {
    const n = now();
    if (running && active) for (const k in vis) if (vis[k]) ms[k] = (ms[k] || 0) + (n - last);
    last = n; active = running && isActive();
  }
  function make(root: Element | null): IntersectionObserver | null {
    if (typeof IntersectionObserver === "undefined") return null;
    return new IntersectionObserver((list) => {
      tick();
      list.forEach((en) => {
        const nm = nameOf.get(en.target); if (!nm) return;
        const h = (isDock(nm) ? 0 : en.rootBounds?.height) || innerHeight;
        const big = en.intersectionRect.height >= 0.5 * h;
        vis[nm] = en.isIntersecting && (en.intersectionRatio >= 0.5 || big);
        if (vis[nm] && running && first[nm] === undefined) first[nm] = Math.round(now() - t0);
      });
    }, { root, threshold: [0, 0.25, 0.5, 0.75, 1] });
  }
  function observerFor(name: AreaName): IntersectionObserver | null {
    if (isDock(name)) return obsDock || (obsDock = make(null));
    return obsContent || (obsContent = make(rootEl));
  }
  function attach(name: AreaName, el: Element) {
    const o = observerFor(name);
    if (!o) return;
    els[name] = el; nameOf.set(el, name); viaObs.set(el, o); o.observe(el);
  }
  function detach(name: AreaName) {
    const prev = els[name]; if (!prev) return;
    viaObs.get(prev)?.unobserve(prev); viaObs.delete(prev); nameOf.delete(prev); delete els[name];
  }
  return {
    observe(name, el) {
      if (NAMES.indexOf(name) < 0) return;
      tick();
      const prev = els[name];
      if (prev === el) return;
      detach(name);
      vis[name] = false;
      if (el) attach(name, el);
    },
    setRoot(el) {
      if (el === rootEl) return;
      tick();
      rootEl = el;
      const keep: [AreaName, Element][] = [];
      for (const k of NAMES) { const e = els[k]; if (e && !isDock(k)) keep.push([k, e]); }
      keep.forEach(([k]) => { detach(k); vis[k] = false; });
      obsContent?.disconnect(); obsContent = null;
      keep.forEach(([k, e]) => attach(k, e));
    },
    begin() {   // elements that stay mounted from one trial to the next keep their visibility state
      for (const k in ms) delete ms[k];
      for (const k in first) delete first[k];
      running = true; t0 = last = now(); active = isActive();
      for (const k in vis) if (vis[k]) first[k] = 0;
    },
    tick,
    end() {
      tick();
      const v: Record<string, number> = {};
      NAMES.forEach((k) => { v[k] = Math.round(ms[k] || 0); });
      const f = Object.assign({}, first);
      running = false; active = false;
      for (const k in vis) vis[k] = false;   // the next trial starts from nothing; the observers report again when its elements are mounted
      return { view_ms: v, first_seen_ms: f };
    },
    dispose() { obsContent?.disconnect(); obsDock?.disconnect(); obsContent = obsDock = null; rootEl = null; nameOf.clear(); viaObs.clear(); for (const k in els) delete els[k as AreaName]; },
  };
}
