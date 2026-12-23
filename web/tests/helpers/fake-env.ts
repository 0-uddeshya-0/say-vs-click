/* Minimal fake browser for the core tests: event targets, storage, fetch, beacon, IntersectionObserver, fake clock. No dependencies. */
type Fn = (e: any) => void;

export class FakeTarget {
  private l = new Map<string, Set<Fn>>();
  addEventListener(type: string, fn: Fn) { if (!this.l.has(type)) this.l.set(type, new Set()); this.l.get(type)!.add(fn); }
  removeEventListener(type: string, fn: Fn) { this.l.get(type)?.delete(fn); }
  count(type: string) { return this.l.get(type)?.size ?? 0; }
  /** Calls the listeners with the given event object itself (the same object an element handler saw). */
  dispatch(e: any) { [...(this.l.get(e.type) ?? [])].forEach((f) => f(e)); return e; }
  /** Calls the listeners with a new plain event object; `target` can be overridden (a fake element). */
  emit(type: string, props: Record<string, unknown> = {}) {
    const e: any = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...props };
    [...(this.l.get(type) ?? [])].forEach((f) => f(e));
    return e;
  }
}

/** An element with a parent chain and data-area attributes, enough for closest() and areaOf(). */
export class FakeEl extends FakeTarget {
  nodeType = 1;
  area: string | null; parentElement: FakeEl | null;
  constructor(area: string | null = null, parentElement: FakeEl | null = null) { super(); this.area = area; this.parentElement = parentElement; }
  closest(sel: string): FakeEl | null {
    if (sel !== "[data-area]") throw new Error("unsupported selector " + sel);
    if (this.area !== null) return this;
    return this.parentElement ? this.parentElement.closest(sel) : null;
  }
  getAttribute(n: string) { return n === "data-area" ? this.area : null; }
}

export class Clock {
  t = 0; wall0 = Date.parse("2026-12-17T10:00:00.000Z");
  now = () => this.t;
  date = () => this.wall0 + this.t;
  advance(ms: number) { this.t += ms; }
}

class Storage1 {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  get length() { return this.m.size; }
}

export interface FetchCall { url: string; init: any; body: any }
export class FakeIO {
  static all: FakeIO[] = [];
  els = new Set<any>();
  disconnected = false;
  cb: (list: any[]) => void;
  root: any;
  constructor(cb: (list: any[]) => void, opts?: { root?: any }) { this.cb = cb; this.root = opts?.root ?? null; FakeIO.all.push(this); }
  observe(el: any) { this.els.add(el); }
  unobserve(el: any) { this.els.delete(el); }
  disconnect() { this.els.clear(); this.disconnected = true; }
  /** Report an element as (not) visible. */
  report(el: any, visible: boolean) {
    this.cb([{ target: el, isIntersecting: visible, intersectionRatio: visible ? 1 : 0, intersectionRect: { height: visible ? 100 : 0 } }]);
  }
}

const KEYS = ["window", "document", "localStorage", "navigator", "screen", "location", "innerWidth", "innerHeight", "matchMedia", "IntersectionObserver", "fetch"];

export class Env {
  clock = new Clock();
  win = new FakeTarget() as FakeTarget & Record<string, any>;
  doc = new FakeTarget() as FakeTarget & Record<string, any>;
  storage = new Storage1();
  fetchCalls: FetchCall[] = [];
  beacons: { url: string; body: string }[] = [];
  downloads: any[] = [];
  /** (url, init) => JSON body; throw to simulate a network error. */
  handler: (url: string, init: any) => any = (url) => (url.indexOf("action=start") >= 0 ? { ok: true, open: true, api: 10, list: 3 } : { ok: true });
  coarse = false;
  focused = true;
  private saved = new Map<string, PropertyDescriptor | undefined>();

  constructor(opts: { width?: number; height?: number; coarse?: boolean; search?: string } = {}) {
    Object.assign(this.win, { innerWidth: opts.width ?? 1280, innerHeight: opts.height ?? 800, scrollY: 0, devicePixelRatio: 1, visualViewport: null });
    this.coarse = !!opts.coarse;
    Object.assign(this.doc, {
      visibilityState: "visible", hasFocus: () => this.focused, documentElement: { scrollHeight: 3000 }, selection: null,
      getSelection: () => this.doc.selection,
      createElement: () => { const a: any = { href: "", download: "", click: () => this.downloads.push({ href: a.href, download: a.download }) }; return a; },
    });
  }

  install(search = ""): this {
    const set = (k: string, v: unknown) => {
      if (!this.saved.has(k)) this.saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
      Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
    };
    const getter = (k: string, f: () => unknown) => {
      if (!this.saved.has(k)) this.saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
      Object.defineProperty(globalThis, k, { get: f, configurable: true });
    };
    set("window", this.win); set("document", this.doc); set("localStorage", this.storage);
    set("navigator", { userAgent: "TestAgent/1.0", language: "en-US", maxTouchPoints: 0, sendBeacon: (url: string, blob: Blob) => { blob.text().then((t) => this.beacons.push({ url, body: t })); return true; } });
    set("screen", { width: 1920, height: 1080 });
    set("location", { origin: "https://study.test", search });
    getter("innerWidth", () => this.win.innerWidth); getter("innerHeight", () => this.win.innerHeight);
    set("matchMedia", (q: string) => ({ matches: /pointer: coarse/.test(q) ? this.coarse : false }));
    set("IntersectionObserver", FakeIO);
    set("fetch", async (url: string, init: any = {}) => {
      this.fetchCalls.push({ url, init, body: typeof init.body === "string" ? init.body : null });
      const out = this.handler(url, init);
      return { json: async () => out };
    });
    FakeIO.all.length = 0;
    return this;
  }

  uninstall() {
    KEYS.forEach((k) => { if (this.saved.has(k)) { const d = this.saved.get(k); if (d) Object.defineProperty(globalThis, k, d); else delete (globalThis as any)[k]; } });
    this.saved.clear();
  }

  // page state changes, as the browser would announce them
  hide() { this.doc.visibilityState = "hidden"; this.doc.emit("visibilitychange"); }
  show() { this.doc.visibilityState = "visible"; this.doc.emit("visibilitychange"); }
  blur() { this.focused = false; this.win.emit("blur"); }
  focus() { this.focused = true; this.win.emit("focus"); }
  posts() { return this.fetchCalls.filter((c) => c.init && c.init.method === "POST"); }
}
