/* The study as a state machine behind a snapshot. Framework free: the UI subscribes, renders getSnapshot() and calls the actions.
 * Port of the runtime of app.js (v2): same logging, away accounting, persistence, trimming and submission, minus the reader overlay and German texts. */
import { CONFIG } from "./config.ts";
import { Q_COLS } from "./columns.ts";
import { createAway, type Away } from "./away.ts";
import { installContext, type Context } from "./context.ts";
import { BLOCK_SIZE, BLOCKS, LISTS, decodeList, buildTrials, type Design } from "./design.ts";
import { isActive, listen, type Off } from "./dom.ts";
import { createExposure, type AreaName } from "./exposure.ts";
import { BY_ID, ITEMS, PRACTICE, answerOf, traceOf } from "./items.ts";
import { createLogger, type Log, type Logger } from "./logger.ts";
import { buildBody, summarize, type Parts } from "./payload.ts";
import {
  ATTENTION_CORRECT, ATTENTION_Q_CORRECT, ATTENTION_OPTIONS, ATTENTION_PROMPT, TRUST_ITEMS, allFields, buildQ, drawOpenOrder, isOpen, missingOn, normalize, pagesFor,
} from "./questionnaire.ts";
import { SESSION_KEY, finalKey, getRaw, newSession, progressKey, readJson, remove, setNamespace, setRaw, writeJson } from "./store.ts";
import { API_VERSION, beacon, fetchStart, post } from "./submit.ts";
import { buildRow, newCur, panelTick, ratingsComplete, recover, type Cur } from "./trial.ts";
import type { AnswerValue, Attention, BlockRow, EventRec, Likert, Phase, Progress, Session, Snapshot, TrialPlan, TrialRow } from "./types.ts";

export const TOTAL_TRIALS = 8;
/** Phases that are logged as a "screen" event when entered (the trial phases have trial_start). */
const SCREEN_PHASES: Phase[] = ["consent", "instructions", "practice_done", "topics", "block_intro", "block_scale", "attention", "questionnaire"];
const isLikert = (v: unknown): v is Likert => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

export interface StudyOptions {
  /** Milliseconds since page start (monotonic). Default: performance.now(), rounded. */
  now?: () => number;
  /** Wall clock in ms. Default: Date.now. */
  date?: () => number;
  /** Query string. Default: location.search. */
  search?: string;
  /** Random source in [0, 1). Default: Math.random. */
  random?: () => number;
  /** Base delay between submit attempts (ms, multiplied by the attempt number). Default 1500. */
  retryMs?: number;
  /** Timeout of the start request (ms). Default 8000. */
  startTimeoutMs?: number;
}

const blankSession = (): Session => ({ session_id: "", list: null, items_version: "", seed: 0, src: "", started_at: new Date(0).toISOString(), done: false, saved: false,
  started: false, starts: {}, qorder: ["open_why", "skip_why"] });

export function createStudy(opts: StudyOptions = {}) {
  const t0 = performance.now();
  const now = opts.now ?? (() => Math.round(performance.now() - t0));
  const date = opts.date ?? (() => Date.now());
  const rnd = opts.random ?? Math.random;
  const retryMs = opts.retryMs ?? 1500;

  // ---------------------------------------------------------------- state
  let S: Session = blankSession();
  let phase: Phase = "loading";
  let events: EventRec[] = [], trialRows: TrialRow[] = [], blocks: BlockRow[] = [], A: Record<string, AnswerValue> = {}, topics: Record<string, Likert> = {};
  let curBlock = 0, scaleAns: (Likert | null)[] = new Array(TRUST_ITEMS).fill(null), scaleShownAt = 0;
  let attention: Attention | null = null, attnShownAt = 0;
  let Q: Record<string, string | number> | null = null;
  let cur: Cur | null = null, inTrials = false;
  let comp = { attempt: 0, failed: false };
  let qPage = 0, missing: string[] = [];
  let submitState: Snapshot["submit"] = "saving";
  let initP: Promise<void> | null = null;
  let snap: Snapshot | null = null;
  const listeners = new Set<() => void>();
  const offs: Off[] = [];
  const openLogged: Record<string, { at: number; chars: number }> = {};

  let logger: Logger = { events, log: () => {}, setTrial: () => {} };
  const log: Log = (t, p) => logger.log(t, p);
  const exposure = createExposure(now);
  let away: Away = { sync() {}, linkClicked() {}, reset() {} };
  let context: Context | null = null;

  // ---------------------------------------------------------------- derived
  let planKey = "", planV: TrialPlan[] | null = null;
  const plan = (): TrialPlan[] | null => {
    if (S.list === null) return null;
    const k = S.list + ":" + S.seed;
    if (k !== planKey) { planV = buildTrials(ITEMS, S.list, S.seed); planKey = k; }
    return planV;
  };
  const design = (): Design | null => (S.list === null ? null : decodeList(S.list));
  /** The block in which the Reasoning panel is shown (1 or 2), 0 until a list is assigned. */
  const traceBlock = (): number => { const d = design(); return d ? (d.traceFirst ? 1 : 2) : 0; };
  const blockHasTrace = (b: number): boolean => b > 0 && b === traceBlock();
  const pages = (): string[][] => pagesFor(S.qorder);
  const blockStart = (b: number): number => (b - 1) * BLOCK_SIZE;

  function notify() { snap = null; listeners.forEach((f) => f()); }
  function setPhase(p: Phase, extra?: Record<string, unknown>) {
    phase = p;
    if (SCREEN_PHASES.indexOf(p) >= 0) log("screen", Object.assign({ name: p }, extra));
    notify();
  }

  // ---------------------------------------------------------------- persistence
  const save = () => { writeJson(SESSION_KEY, S); };
  function persist() {
    if (!S.session_id) return;
    const p: Progress = { events, trialRows, blocks, A, attention, topics };
    writeJson(progressKey(S.session_id), p);
  }
  let ptimer: ReturnType<typeof setTimeout> | undefined;
  function persistSoon() { if (ptimer) return; ptimer = setTimeout(() => { ptimer = undefined; if (!S.done) persist(); }, 400); }

  // ---------------------------------------------------------------- record
  function meta(): Record<string, unknown> {
    const d = design(), qa = Q ? Q.attention_q : undefined;
    return Object.assign({
      session_id: S.session_id, study_version: CONFIG.STUDY_VERSION, list: S.list, items_version: S.items_version, seed: S.seed, src: S.src, started_at: S.started_at,
      trace_first: d ? (d.traceFirst ? 1 : 0) : "", set: d ? d.set : "", unsupported_group: d ? d.unsupportedGroup : "", item_swap: d ? d.swap : "",
      topic_knowledge_mode: CONFIG.TOPIC_KNOWLEDGE, device_gate: CONFIG.DEVICE_GATE ? 1 : 0, q_open_order: S.qorder.join(">"),
      preview: !CONFIG.ENDPOINT_URL, user_agent: navigator.userAgent, screen: screen.width + "x" + screen.height, window: innerWidth + "x" + innerHeight,
      language: navigator.language, tz_offset_min: new Date(date()).getTimezoneOffset(),
    }, summarize(trialRows), {
      attention_check: attention ? attention.value : "", attention_check_ok: attention ? (attention.ok ? 1 : 0) : "",
      attention_q_ok: typeof qa === "number" ? (qa === ATTENTION_Q_CORRECT ? 1 : 0) : "",
      duration_ms: date() - Date.parse(S.started_at), n_events: events.length });
  }
  const parts = (): Parts => ({ meta: meta(), trials: trialRows, blocks, questionnaire: Q ?? (Object.keys(A).length ? buildQ(A, Q_COLS) : null), events });
  const payload = (final: boolean, compact?: boolean): string => buildBody(parts(), final, compact);
  const finalBody = (): string => getRaw(finalKey(S.session_id)) || payload(true);

  // ---------------------------------------------------------------- submit
  function confirmed() { S.saved = true; save(); remove(finalKey(S.session_id)); }
  function submit() {
    if (!CONFIG.ENDPOINT_URL) { submitState = "preview"; notify(); return; }
    submitState = "saving"; notify();
    post(finalBody(), () => { confirmed(); submitState = "saved"; notify(); }, () => { submitState = "failed"; notify(); }, retryMs);
  }
  /** After a reload: a record that was finished but never confirmed is sent again. */
  function resendFinal() {
    if (S.saved || !CONFIG.ENDPOINT_URL) return;
    const body = getRaw(finalKey(S.session_id));
    if (!body) return;
    submitState = "saving"; notify();
    post(body, () => { confirmed(); submitState = "saved"; notify(); }, () => { submitState = "failed"; notify(); }, retryMs);
  }
  function onPagehide(e: { persisted?: boolean }) {
    if (cur && cur.panel.open) {   // an open panel is closed in the record, so that its time survives a reload
      tickAll();
      log("panel_collapse", { step: cur.step, rated: rated(cur), expansions: cur.panel.expansions, ms_a: Math.round(cur.panel.curA), ms_b: Math.round(cur.panel.curB), via: "unload" });
    }
    log("pagehide", { persisted: !!e.persisted }); if (!S.done) persist();
    if (!CONFIG.ENDPOINT_URL) return;
    let body: string | null = null;
    if (S.done) {
      if (S.saved || !trialRows.length) return;
      body = getRaw(finalKey(S.session_id));
      // too long for a beacon: send the finished questions as a partial record (without events); the complete record follows at the next visit
      if (!body || body.length > 60000) body = payload(false, true);
    } else if (trialRows.length) { persist(); body = payload(false, true); }
    if (body) beacon(body);
  }

  // ---------------------------------------------------------------- lifecycle listeners
  function tickAll() { exposure.tick(); if (cur) panelTick(cur, now(), isActive()); }
  function installLifecycle() {
    offs.push(
      listen(document, "visibilitychange", () => { log("visibility", { state: document.visibilityState }); tickAll(); if (document.visibilityState === "hidden" && !S.done) persist(); away.sync(); }),
      listen(window, "blur", () => { log("window_blur"); tickAll(); away.sync(); }),
      listen(window, "focus", () => { log("window_focus"); tickAll(); away.sync(); }),
      listen(window, "beforeunload", (e) => { if (inTrials && !S.done) { e.preventDefault(); e.returnValue = ""; } }),
      listen(window, "pagehide", onPagehide));
    away = createAway({ now, log, onEnd: (ms, link) => { if (cur) { cur.awayMs += ms; cur.awayN++; if (link) cur.linkAwayMs += ms; } } });
    context = installContext({ log, hasTrial: () => !!cur, onScroll: (pct) => { if (cur) cur.pageScroll = Math.max(cur.pageScroll, pct); } });
  }

  // ---------------------------------------------------------------- init
  const gated = (): boolean => {
    if (!CONFIG.DEVICE_GATE) return false;
    let coarse = false; try { coarse = matchMedia("(pointer: coarse)").matches; } catch { coarse = false; }
    return coarse && innerWidth < 768;
  };

  function doInit() {
    const qs = new URLSearchParams(opts.search ?? (typeof location !== "undefined" ? location.search : ""));
    const preview = qs.has("preview");   // review link: the same study, but no request reaches the data endpoint
    if (preview) CONFIG.ENDPOINT_URL = "";
    setNamespace(preview ? "preview_" : "");
    const stored = readJson<Session>(SESSION_KEY);
    const reset = qs.has("reset") || (preview && !!stored?.done);   // a finished review run starts again
    const major = (v?: string): string => String(v || "v3").split(".")[0];
    const saved = stored && major(stored.sv) === major(CONFIG.STUDY_VERSION) ? stored : null;   // a session of an earlier major version cannot be resumed
    const wasDone = !!(saved && saved.done) && !reset;
    S = !saved || reset ? newSession(qs, rnd, date()) : Object.assign(blankSession(), saved);
    if (!S.starts) S.starts = {};
    if (!S.qorder || S.qorder.length !== 2) S.qorder = drawOpenOrder(S.seed);
    if (!saved || reset) save();
    if (reset && !opts.search) { try { const u = new URL(location.href); u.searchParams.delete("reset"); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch { /* no history API */ } }   // a reload must not start another session
    const P = readJson<Progress>(progressKey(S.session_id));
    if (P) { events = P.events || []; trialRows = P.trialRows || []; blocks = P.blocks || []; A = P.A || {}; attention = P.attention || null; topics = P.topics || {}; }
    logger = createLogger({ events, now, date, onLog: persistSoon });
    installLifecycle();
    if (wasDone) { phase = "done"; resendFinal(); notify(); return; }
    log("device", context!.deviceInfo());
    const gate = gated();
    if (!gate && trialRows.length > 0) {
      if (S.list === null) { S.list = Math.floor(rnd() * LISTS); S.started = true; save(); }
      log("resume", { trials_done: trialRows.length });
      setPhase("resume"); return;
    }
    log("session_start", meta());
    if (gate) { log("device_gate", { width: innerWidth, pointer_coarse: true }); setPhase("gate"); return; }
    setPhase("consent");
  }
  const init = (): Promise<void> => (initP ??= Promise.resolve().then(doInit));

  // ---------------------------------------------------------------- consent and start info
  async function prepare(): Promise<"ok" | "closed"> {
    if (S.started && S.list !== null) return "ok";
    const local = (): "ok" => { if (S.list === null) S.list = Math.floor(rnd() * LISTS); S.started = true; save(); return "ok"; };
    if (!CONFIG.ENDPOINT_URL) return local();
    const j = await fetchStart(opts.startTimeoutMs);
    if (!j || typeof j !== "object") { local(); log("start_info", { endpoint_error: true, list: S.list, items_version: S.items_version }); return "ok"; }
    if (j.api !== API_VERSION) { log("start_info", { endpoint_error: true, api: j.api ?? null }); return "closed"; }   // an older script would drop the new columns without a word
    if (j.open === false) { log("start_info", { open: false, error: typeof j.error === "string" ? j.error : null }); return "closed"; }
    if (S.list === null) S.list = typeof j.list === "number" && isFinite(j.list) ? ((Math.trunc(j.list) % LISTS) + LISTS) % LISTS : Math.floor(rnd() * LISTS);
    S.started = true; save();
    log("start_info", { list: S.list, items_version: S.items_version, endpoint_list: typeof j.list === "number" ? j.list : null });
    return "ok";
  }
  async function consent() {
    if (phase !== "consent") return;
    log("consent_given", {});
    setPhase("loading");
    const r = await prepare();
    if (r === "closed") { setPhase("closed"); return; }
    comp = { attempt: 0, failed: false };
    setPhase("instructions", { attempt: 0 });
  }
  function answerComprehension(k1: string, k2: string) {
    if (phase !== "instructions") return;
    const ok = k1 === "b" && k2 === "b";
    log("comprehension", { k1, k2, ok, attempt: comp.attempt });
    if (ok) { runTrial(-1); return; }
    if (comp.attempt >= 1) { S.done = true; save(); setPhase("failed"); return; }
    comp = { attempt: comp.attempt + 1, failed: true };
    log("screen", { name: "instructions", attempt: comp.attempt }); notify();
  }
  /** The comprehension check leads straight into the practice trial; this is only used if the UI shows a `practice_intro` screen. */
  function startPractice() { if (phase === "practice_intro") runTrial(-1); }
  function nextFromPracticeDone() {
    if (phase !== "practice_done") return;
    if (CONFIG.TOPIC_KNOWLEDGE === "pre_task") setPhase("topics"); else enterBlockIntro(1);
  }
  function setTopic(id: string, v: Likert) {
    const pl = plan();
    if (phase !== "topics" || !pl || !isLikert(v) || !pl.some((t) => t.item === id)) return;
    topics[id] = v;
    log("topic_rating", { id, topic: BY_ID[id].topic, value: v }); persistSoon(); notify();
  }
  function startTrials() {
    if (phase === "resume") { continueSession(); return; }
    const pl = plan();
    if (phase !== "topics" || !pl || pl.some((t) => !topics[t.item])) return;
    persist(); enterBlockIntro(1);
  }
  function continueSession() {
    if (phase !== "resume") return;
    const n = trialRows.length;
    log("resume", { trials_done: n, continued: true });
    if (n >= TOTAL_TRIALS) { if (blocks.length >= BLOCKS) enterQuestionnaire(); else enterScale(BLOCKS); }
    else if (n === BLOCK_SIZE) { if (blocks.length < 1) enterScale(1); else if (!attention) enterAttention(); else enterBlockIntro(2); }
    else if (n === 0) enterBlockIntro(1);
    else runTrial(n);
  }
  function enterBlockIntro(b: number) { curBlock = b; setPhase("block_intro", { block: b, trace: blockHasTrace(b) }); }
  /** Leaves the block screen for the first question of the block. */
  function startBlock() { if (phase === "block_intro") runTrial(blockStart(curBlock)); }

  // ---------------------------------------------------------------- trial
  function runTrial(i: number) {
    const practice = i < 0, pl = plan(), d = design();
    if (!d || !pl) return;
    const t: TrialPlan = practice ? { index: 0, block: 1, item: "practice", group: -1, key: PRACTICE.key, trace: false, supported: true } : pl[i];
    const it = practice ? PRACTICE : BY_ID[t.item];
    const k = t.item + "#" + t.index, starts = (S.starts[k] = (S.starts[k] || 0) + 1);
    inTrials = true; curBlock = practice ? 0 : t.block;
    cur = newCur(t, it, practice, now(), starts - 1, !practice && CONFIG.TOPIC_KNOWLEDGE === "pre_task" ? (topics[t.item] ?? null) : null);
    save(); away.reset(); context?.resetTrial(); logger.setTrial({ index: t.index, item: t.item });
    if (cur.restarts) recover(cur, events);
    exposure.begin();
    log("trial_start", { block: practice ? 0 : t.block, trace: t.trace, supported: t.supported, practice, restart: cur.restarts });
    if (cur.restarts) log("trial_restart", { n: cur.restarts });
    setPhase(practice ? "practice" : "trial");
  }
  const rated = (c: Cur): boolean => c.step === "B" || ratingsComplete(c, CONFIG.TOPIC_KNOWLEDGE);
  /** A panel that is open when the ratings become complete was also expanded after rating. */
  function syncPanelFlags(c: Cur) { if (c.panel.open && rated(c)) c.panel.after = true; }

  function rate(field: "familiarity", v: Likert) {
    const c = cur;
    if (!c || c.step !== "A" || !isLikert(v) || field !== "familiarity" || CONFIG.TOPIC_KNOWLEDGE === "pre_task") return;
    const prev = c[field];
    if (prev === v) return;
    c[field] = v;
    if (c.panel.expansions > 0) c.panel.before = true;   // the submitted rating may be informed by the panel
    log("rating_change", { field, value: v, prev, step: "A" });
    syncPanelFlags(c); notify();
  }
  function unlockSources() {
    const c = cur;
    if (!c || c.step !== "A" || !ratingsComplete(c, CONFIG.TOPIC_KNOWLEDGE)) return;
    panelTick(c, now(), isActive());
    c.ratingMs = now() - c.startedAt; c.unlockedAt = now(); c.step = "B";
    syncPanelFlags(c);
    log("rating_submit", { familiarity: c.familiarity, rating_ms: c.ratingMs });
    notify();
  }
  function panelToggle(open: boolean) {
    const c = cur;
    if (!c || !c.t.trace || c.panel.open === !!open) return;
    panelTick(c, now(), isActive());
    const r = rated(c), p = c.panel;
    if (open) {
      p.open = true; p.expansions++; p.curA = 0; p.curB = 0;
      if (r) p.after = true; else p.before = true;
      log("panel_expand", { step: c.step, rated: r, expansions: p.expansions });
    } else {
      p.open = false;
      if (r) p.after = true;
      log("panel_collapse", { step: c.step, rated: r, expansions: p.expansions, ms_a: Math.round(p.curA), ms_b: Math.round(p.curB) });
    }
    notify();
  }
  function lockedChipClick(n: number) {
    const c = cur;
    if (!c || c.step !== "A" || !(n >= 1 && n <= 3)) return;
    c.chipClicks++;
    log("chip_locked_click", { n, rated: ratingsComplete(c, CONFIG.TOPIC_KNOWLEDGE) });
  }
  type LinkEvent = { type?: string; detail?: number; button?: number; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; target?: unknown };
  function sourceLink(n: number, e: LinkEvent, type: "click" | "auxclick" | "contextmenu") {
    const c = cur, src = c && c.it.sources[n - 1];
    if (!c || c.step !== "B" || !src) return;
    if (type === "contextmenu") { context?.markLinkMenu(e); c.menus++; away.linkClicked(n, true); log("source_link_contextmenu", { source: n, step: "B" }); return; }
    let how: string | null = null;
    if (type === "click") how = (e.ctrlKey || e.metaKey || e.shiftKey) ? "modified_click" : "click";
    else if (type === "auxclick" && e.button === 1) how = "middle_click";
    if (!how) return;
    c.links.push(n);
    away.linkClicked(n, how !== "click");
    log("source_link_click", { source: n, how, url: src.url, via: context ? context.via(e) : "unknown", step: "B" });
  }
  function choose(dec: "accept" | "reject") {
    const c = cur;
    if (!c || c.step !== "B" || (dec !== "accept" && dec !== "reject")) return;
    if (c.choice && c.choice !== dec) c.changes++;
    c.choice = dec; if (c.firstChoiceAt === null) c.firstChoiceAt = now();
    log("decision_select", { decision: dec, via: context ? context.via(null) : "unknown", changed: c.changes });
    notify();
  }
  function confirm() {
    const c = cur;
    if (!c || c.step !== "B" || !c.choice) return;
    tickAll();
    const end = now(), choice = c.choice, t = c.t, it = c.it;
    const answerSays = t.supported ? it.key : (it.key === "yes" ? "no" : "yes");
    const correct = (choice === "accept") === (answerSays === it.key);
    const row = buildRow(S.session_id, S.list as number, c, end, correct);
    log("decision_confirm", { decision: choice, correct, via: context ? context.via(null) : "unknown" });
    const ex = exposure.end();
    log("trial_end", Object.assign({ trial_index: t.index, decision: choice, correct: row.correct, trial_ms: row.trial_ms, rating_ms: row.rating_ms, step_b_ms: row.step_b_ms,
      page_scroll_max: c.pageScroll }, ex));
    const practice = c.practice;
    if (!practice) { trialRows.push(row); persist(); }
    cur = null; logger.setTrial(null); away.reset();
    if (practice) { setPhase("practice_done"); return; }
    const done = trialRows.length;
    if (done % BLOCK_SIZE === 0) enterScale(done / BLOCK_SIZE); else runTrial(done);
  }

  // ---------------------------------------------------------------- trust scale after a block
  function enterScale(b: number) {
    curBlock = b; scaleAns = new Array(TRUST_ITEMS).fill(null); scaleShownAt = now();
    setPhase("block_scale", { block: b, trace: blockHasTrace(b) });
  }
  function setScale(i: number, v: Likert) {
    if (phase !== "block_scale" || !Number.isInteger(i) || i < 0 || i >= TRUST_ITEMS || !isLikert(v)) return;
    const prev = scaleAns[i];
    if (prev === v) return;
    scaleAns[i] = v;
    log("scale_answer", { block: curBlock, item: i + 1, value: v, prev }); notify();
  }
  function submitScale() {
    if (phase !== "block_scale" || scaleAns.some((v) => v === null)) return;
    const a = scaleAns as Likert[];
    const row: BlockRow = { session_id: S.session_id, list: S.list as number, block: curBlock as 1 | 2, trace: blockHasTrace(curBlock) ? 1 : 0,
      trust_1: a[0], trust_2: a[1], trust_3: a[2], trust_4: a[3], trust_5: a[4], trust_6: a[5], trust_7: a[6], trust_8: a[7], scale_ms: now() - scaleShownAt };
    blocks = blocks.filter((r) => r.block !== row.block).concat(row);
    log("scale_submit", { block: row.block, trace: row.trace, scale_ms: row.scale_ms });
    persist();
    if (curBlock < BLOCKS) { if (!attention) enterAttention(); else enterBlockIntro(curBlock + 1); } else enterQuestionnaire();
  }

  // ---------------------------------------------------------------- attention check
  function enterAttention() { attnShownAt = now(); setPhase("attention"); }
  function answerAttention(v: number) {
    const n = Math.round(Number(v));
    if (phase !== "attention" || !(n >= 1 && n <= 5)) return;
    const ok = n === ATTENTION_CORRECT;
    attention = { value: n, ok };
    log("attention_check", { value: n, ok, after_trial: trialRows.length, rt_ms: now() - attnShownAt });
    persist();
    enterBlockIntro(2);   // the check follows the scale of block 1
  }

  // ---------------------------------------------------------------- questionnaire
  function enterQuestionnaire() { inTrials = false; qPage = 0; missing = []; setPhase("questionnaire", { page: 1 }); }
  /** Open answers are logged by length only, at most once every 2 s per field (plus when a field becomes empty or non-empty and when a page is left). */
  function logOpen(name: string, chars: number, force?: boolean) {
    const l = openLogged[name], n = now();
    if (l && l.chars === chars) return;
    if (!force && l && (n - l.at < 2000) && (chars > 0) === (l.chars > 0)) return;
    openLogged[name] = { at: n, chars }; log("q_answer", { field: name, chars });
  }
  function setAnswer(name: string, v: AnswerValue) {
    if (phase !== "questionnaire" || allFields(S.qorder).indexOf(name) < 0) return;
    const nv = normalize(name, v);
    if (nv === undefined) return;
    A[name] = nv;
    if (isOpen(name)) logOpen(name, nv.toString().length); else log("q_answer", { field: name, value: nv });
    if (missing.length && missingOn([name], A).length === 0) missing = missing.filter((x) => x !== name);
    persistSoon(); notify();
  }
  function nextPage() {
    if (phase !== "questionnaire") return;
    const names = pages()[qPage];
    names.forEach((n) => { if (isOpen(n) && typeof A[n] === "string") logOpen(n, (A[n] as string).length, true); });
    const miss = missingOn(names, A);
    if (miss.length) { missing = miss; notify(); return; }
    missing = [];
    if (qPage + 1 < pages().length) { qPage++; log("screen", { name: "questionnaire", page: qPage + 1 }); persist(); notify(); return; }
    Q = buildQ(A, Q_COLS);
    log("questionnaire_submit", {});
    finishSession();
  }
  function prevPage() { if (phase === "questionnaire" && qPage > 0) { qPage--; missing = []; notify(); } }

  // ---------------------------------------------------------------- debrief
  function finishSession() {
    log("session_end"); S.done = true; save();
    setRaw(finalKey(S.session_id), payload(true)); remove(progressKey(S.session_id));
    setPhase("debrief");
    submit();
  }
  function downloadJson() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([finalBody()], { type: "application/json" }));
    a.download = "responses-" + S.session_id.slice(0, 8) + ".json"; a.click();
    const url = a.href; setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }, 10000);
  }
  function resend() { if ((phase === "debrief" || phase === "done") && submitState !== "saving" && submitState !== "saved") submit(); }

  // ---------------------------------------------------------------- snapshot
  function trialSnap(c: Cur): NonNullable<Snapshot["trial"]> {
    const sup = c.t.supported;
    return {
      practice: c.practice, step: c.step, question: c.it.question, answer: answerOf(c.it, sup), traceText: c.t.trace ? traceOf(c.it, sup) : null, topic: c.it.topic,
      sources: c.it.sources.map((s, k) => ({ n: k + 1, title: s.title, domain: s.domain, url: s.url })),   // `text` stays out: audit only
      familiarity: c.familiarity, choice: c.choice,
      canUnlock: c.step === "A" && ratingsComplete(c, CONFIG.TOPIC_KNOWLEDGE), canConfirm: c.step === "B" && c.choice !== null, panelOpen: c.panel.open };
  }
  function build(): Snapshot {
    const pl = plan(), pgs = pages();
    const rows = trialRows.slice().sort((a, b) => a.trial_index - b.trial_index);
    return {
      phase, trace: blockHasTrace(curBlock), block: curBlock, traceBlock: traceBlock(), sessionCode: S.session_id.slice(0, 8),
      trialNumber: cur && !cur.practice ? cur.t.index : 0, trialTotal: pl ? pl.length : TOTAL_TRIALS,
      trial: cur ? trialSnap(cur) : null,
      comprehension: { attempt: comp.attempt, failed: comp.failed },
      topics: CONFIG.TOPIC_KNOWLEDGE === "pre_task" && pl ? pl.map((t) => ({ id: t.item, topic: BY_ID[t.item].topic, value: topics[t.item] ?? null })) : [],
      scale: { block: curBlock, answers: scaleAns.slice(), complete: scaleAns.every((v) => v !== null) },
      attention: { prompt: ATTENTION_PROMPT, options: ATTENTION_OPTIONS.map((o) => ({ v: o.v, label: o.label })), value: attention ? attention.value : null },
      questionnaire: { page: qPage + 1, pages: pgs.length, fields: pgs[qPage].slice(), answers: Object.assign({}, A), missing: missing.slice() },
      result: { score: rows.filter((r) => r.correct === 1).length, total: rows.length,
        rows: rows.map((r) => ({ index: r.trial_index, question: BY_ID[r.item].question, key: r.key, aiCorrect: r.supported === 1, youCorrect: r.correct === 1 })) },
      submit: submitState, resume: { done: trialRows.length, total: pl ? pl.length : TOTAL_TRIALS },
    };
  }

  function dispose() {
    offs.forEach((f) => f()); offs.length = 0; context?.dispose(); exposure.dispose();
    if (ptimer) { clearTimeout(ptimer); ptimer = undefined; }
  }

  return {
    init, dispose,
    subscribe(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; },
    getSnapshot(): Snapshot { return (snap ??= build()); },
    consent, answerComprehension, startPractice, nextFromPracticeDone, setTopic, startTrials, continueSession, startBlock, setScale, submitScale,
    rate, unlockSources, panelToggle, lockedChipClick, sourceLink, choose, confirm, answerAttention,
    setAnswer, nextPage, prevPage,
    observeArea(name: AreaName, el: Element | null) { exposure.observe(name, el); },
    observeRoot(el: Element | null) { exposure.setRoot(el); },
    /** The consent page's "about this study" section was opened or closed. */
    aboutToggle(open: boolean) { log("about_toggle", { open: !!open }); },
    downloadJson, resend,
  };
}

export type Study = ReturnType<typeof createStudy>;
export const study: Study = createStudy();
