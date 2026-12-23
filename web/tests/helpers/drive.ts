/* Drives a study through its actions the way the UI does. */
import assert from "node:assert/strict";
import { createStudy, type Study, type StudyOptions } from "../../src/core/study.ts";
import type { Likert } from "../../src/core/types.ts";
import type { Env } from "./fake-env.ts";

export function mk(env: Env, opts: StudyOptions = {}): Study {
  return createStudy({ now: env.clock.now, date: env.clock.date, retryMs: 1, random: seeded(7), ...opts });
}
export function seeded(n: number): () => number {
  let a = n; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
}
export const tick = () => new Promise((r) => setTimeout(r, 5));

/** init + consent + both comprehension answers: leaves the practice trial on screen. */
export async function toPractice(s: Study) {
  await s.init(); assert.equal(s.getSnapshot().phase, "consent");
  await s.consent(); assert.equal(s.getSnapshot().phase, "instructions");
  s.answerComprehension("b", "b"); assert.equal(s.getSnapshot().phase, "practice");
}

export interface TrialOpts { fam?: Likert; links?: number[]; choice?: "accept" | "reject"; panel?: boolean; ms?: number; beforeConfirm?: () => void }

/** One trial on screen: step A, step B, confirm. Time passes through env.clock. */
export function playTrial(env: Env, s: Study, o: TrialOpts = {}) {
  const ms = o.ms ?? 1000;
  const snap = () => s.getSnapshot();
  assert.equal(snap().trial!.step, "A");
  env.clock.advance(ms);
  if (snap().trial!.familiarity === null) s.rate("familiarity", o.fam ?? 3);
  assert.equal(snap().trial!.canUnlock, true);
  env.clock.advance(ms);
  s.unlockSources();
  assert.equal(snap().trial!.step, "B");
  env.clock.advance(ms); s.answerShown();
  if (o.panel) { s.panelToggle(true); env.clock.advance(ms); s.panelToggle(false); }
  for (const n of o.links ?? []) { env.clock.advance(100); s.sourceLink(n, { type: "click", detail: 1 }, "click"); }
  env.clock.advance(ms);
  s.choose(o.choice ?? "accept");
  env.clock.advance(ms);
  o.beforeConfirm?.();
  s.confirm();
}

/** Answers whatever sits between two trials: the trust scale after a block, the attention check, the intro of the next block. Stops at a trial or the questionnaire. */
export function settle(s: Study, att = 4, scale: Likert[] = [4, 4, 4, 4, 4, 4, 4, 4]) {
  for (let guard = 0; guard < 10; guard++) {
    const p = s.getSnapshot().phase;
    if (p === "block_scale") { scale.forEach((v, i) => s.setScale(i, v)); s.submitScale(); }
    else if (p === "attention") s.answerAttention(att);
    else if (p === "block_intro") s.startBlock();
    else return;
  }
}

/** practice trial, then (pre_task) topics, the intro of block 1, then trials 1..n via playTrial; the screens between the trials are answered by settle. */
export function playAll(env: Env, s: Study, n = 8, o: (i: number) => TrialOpts = () => ({})) {
  playTrial(env, s, { choice: "accept" });
  assert.equal(s.getSnapshot().phase, "practice_done");
  s.nextFromPracticeDone();
  if (s.getSnapshot().phase === "topics") { for (const t of s.getSnapshot().topics) s.setTopic(t.id, 3); s.startTrials(); }
  assert.equal(s.getSnapshot().phase, "block_intro"); s.startBlock();
  for (let i = 0; i < n; i++) {
    assert.equal(s.getSnapshot().phase, "trial");
    playTrial(env, s, o(i));
    settle(s);
  }
}

export function answerQuestionnaire(s: Study, over: Record<string, string | number> = {}) {
  const ans: Record<string, string | number> = { open_why: "I looked when unsure", skip_why: "I already knew it", trace_use: "to check the steps", comment: "",
    habit_check: "sometimes", ai_use: "weekly", attention_q: 2, age: "25-34", education: "master", english: "advanced", ...over };
  for (let p = 0; p < 3; p++) {
    for (const f of s.getSnapshot().questionnaire.fields) if (ans[f] !== undefined && ans[f] !== "") s.setAnswer(f, ans[f]);
    s.nextPage();
  }
}

import { afterEach, beforeEach } from "node:test";
import { CONFIG } from "../../src/core/config.ts";
import { Env as EnvClass } from "./fake-env.ts";

export const ENDPOINT = "https://script.test/exec";

/** Per-test environment: fresh fake browser, default config, study disposed afterwards. */
export function harness() {
  const h = {
    env: null as unknown as EnvClass,
    study: null as Study | null,
    /** fresh browser (new storage) */
    browser(search = "", o: ConstructorParameters<typeof EnvClass>[0] = {}) { h.study?.dispose(); h.env?.uninstall(); h.env = new EnvClass(o).install(search); return h.env; },
    /** a page load in the current browser (same storage) */
    load(search = "", so: StudyOptions = {}) { h.study?.dispose(); h.study = mk(h.env, { search, ...so }); return h.study; },
  };
  beforeEach(() => { CONFIG.ENDPOINT_URL = ENDPOINT; CONFIG.TOPIC_KNOWLEDGE = "per_trial"; CONFIG.DEVICE_GATE = true; });
  afterEach(() => { h.study?.dispose(); h.study = null; h.env?.uninstall(); });
  return h;
}

/** practice done, block intro passed, trial 1 on screen (step A). */
export async function toTrial1(h: ReturnType<typeof harness>, search: string) {
  h.browser(search); const s = h.load(search);
  await toPractice(s); playTrial(h.env, s); s.nextFromPracticeDone();
  assert.equal(s.getSnapshot().phase, "block_intro"); s.startBlock();
  assert.equal(s.getSnapshot().phase, "trial");
  return s;
}

export const sessionOf = (env: Env) => JSON.parse(env.storage.getItem("svc3_session")!);
export const progressOf = (env: Env) => JSON.parse(env.storage.getItem("svc3_progress_" + sessionOf(env).session_id)!);
export const evOf = (env: Env, type: string) => (progressOf(env).events as any[]).filter((e) => e.type === type);
