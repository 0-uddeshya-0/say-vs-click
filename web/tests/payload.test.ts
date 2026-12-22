import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { CORE_EVENTS, LOW_EVENTS, MAX_BODY, buildBody, summarize } from "../src/core/payload.ts";
import type { EventRec, TrialRow } from "../src/core/types.ts";
import { answerQuestionnaire, ENDPOINT, harness, playTrial, tick, toPractice , settle } from "./helpers/drive.ts";
describe("payload", () => {
  const h = harness();
  const ev = (type: string, i: number, pad = 0): EventRec => ({ seq: i, t: i, wall: "2026-12-17T10:00:00.000Z", trial: null, item: null, type, visible: true, payload: pad ? { pad: "x".repeat(pad) } : null });
  const parts = (events: EventRec[]) => ({ meta: { session_id: "s", study_version: "t" }, trials: [{ trial_index: 1 } as unknown as TrialRow], questionnaire: { age: "25-34" }, events });
  const types = (body: string): Record<string, number> => JSON.parse(body).events.reduce((o: Record<string, number>, e: EventRec) => { o[e.type] = (o[e.type] || 0) + 1; return o; }, {});

  test("priorities: LOW and CORE are disjoint; the events of the study are all classified", () => {
    assert.deepEqual(Object.keys(LOW_EVENTS).filter((k) => k in CORE_EVENTS), []);
    for (const t of ["rating_submit", "rating_change", "panel_expand", "panel_collapse", "source_link_click", "away_start", "away_end", "attention_check", "topic_rating", "trial_end", "q_answer", "device_gate"]) assert.ok(CORE_EVENTS[t], t);
    for (const t of ["text_select", "copy", "contextmenu", "viewport", "zoom", "connectivity", "visibility", "window_blur", "window_focus", "chip_locked_click"]) assert.ok(LOW_EVENTS[t], t);
    for (const t of ["reader_scroll", "source_open", "source_close", "language_switch"]) assert.ok(!(t in LOW_EVENTS) && !(t in CORE_EVENTS), t + " belongs to the removed reader / language switch");
  });

  test("small record: all events, nothing dropped, final flag and trial count in meta", () => {
    const events = [ev("device", 1), ev("copy", 2), ev("client_error", 3)];
    const b = JSON.parse(buildBody(parts(events), true));
    assert.equal(b.events.length, 3); assert.equal(b.meta.events_dropped, 0); assert.equal(b.meta.final, true); assert.equal(b.meta.n_trials_done, 1);
    assert.equal(JSON.parse(buildBody(parts(events), false)).meta.final, false);
  });

  test("above 270000 characters, events of lower priority go first (stage 1: LOW removed)", () => {
    const events: EventRec[] = [];
    for (let i = 0; i < 60; i++) events.push(ev("trial_end", events.length + 1, 200), ev("client_error", events.length + 2, 100));
    for (let i = 0; i < 700; i++) events.push(ev(i % 2 ? "text_select" : "visibility", events.length + 1, 400));
    assert.ok(buildBody(parts(events), true).length > 0);
    const full = JSON.stringify(parts(events).events).length; assert.ok(full > MAX_BODY, "fixture is oversized: " + full);
    const body = buildBody(parts(events), true), t = types(body), b = JSON.parse(body);
    assert.ok(body.length <= MAX_BODY);
    assert.equal(t.text_select, undefined); assert.equal(t.visibility, undefined); assert.equal(t.trial_end, 60); assert.equal(t.client_error, 60);
    assert.equal(b.meta.events_dropped, 700); assert.equal(b.trials.length, 1); assert.deepEqual(b.questionnaire, { age: "25-34" });
  });

  test("stage 2: only CORE events remain when the record is still too large", () => {
    const events: EventRec[] = [];
    for (let i = 0; i < 40; i++) events.push(ev("trial_end", events.length + 1, 300));
    for (let i = 0; i < 900; i++) events.push(ev("client_error", events.length + 1, 300));
    for (let i = 0; i < 200; i++) events.push(ev("copy", events.length + 1, 300));
    const body = buildBody(parts(events), true), t = types(body);
    assert.ok(body.length <= MAX_BODY);
    assert.deepEqual(t, { trial_end: 40 }); assert.equal(JSON.parse(body).meta.events_dropped, 1100);
  });

  test("stage 3: nothing but the finished record when even CORE events do not fit", () => {
    const events: EventRec[] = [];
    for (let i = 0; i < 1200; i++) events.push(ev("trial_end", i + 1, 300));
    const body = buildBody(parts(events), true), b = JSON.parse(body);
    assert.deepEqual(b.events, []); assert.equal(b.meta.events_dropped, 1200); assert.equal(b.trials.length, 1); assert.deepEqual(b.questionnaire, { age: "25-34" }); assert.ok(body.length < MAX_BODY);
  });

  test("compact record (beacon): no events, trials and questionnaire kept, events_dropped 0", () => {
    const events = [ev("device", 1, 400000)];
    const body = buildBody(parts(events), false, true), b = JSON.parse(body);
    assert.deepEqual(b.events, []); assert.equal(b.meta.events_dropped, 0); assert.equal(b.meta.final, false); assert.equal(b.trials.length, 1); assert.ok(body.length < 2000);
  });

  test("summarize: totals from the rows", () => {
    const row = (o: Partial<TrialRow>) => ({ correct: 0, decision: "reject", opened_any: 0, n_link_clicks: 0, n_link_menu: 0, n_chip_locked_clicks: 0, panel_expansions: 0, panel_expanded_ms: 0, restarts: 0,
      link_away_ms: 0, away_ms: 0, supported: 1, verification_success: 0, trial_ms: 1000, ...o }) as unknown as TrialRow;
    const s = summarize([row({ correct: 1, decision: "accept", n_link_clicks: 2, opened_any: 1, panel_expansions: 2, panel_expanded_ms: 500 }),
      row({ supported: 0, decision: "reject", opened_any: 1, verification_success: 1, n_link_clicks: 1, n_chip_locked_clicks: 3, restarts: 1, away_ms: 7 }), row({ supported: 0, correct: 1 })]);
    assert.deepEqual(s, { n_correct: 2, n_accept: 1, n_trials_source_opened: 2, n_trials_link_clicked: 2, n_link_clicks: 3, n_link_menu: 0, n_chip_locked_clicks: 3, n_panel_expansions: 2, panel_expanded_ms: 500,
      n_restarts: 1, link_away_ms: 0, away_ms: 7, n_unsupported_rejected: 2, n_verification_success: 1, trials_ms: 3000 });
  });

  test("a whole session with a very large event history is trimmed to the limit and still stores the complete trials and questionnaire", async () => {
    h.browser("?list=3");
    // an earlier page load left 3000 events of low priority behind
    const id = "11111111-2222-3333-4444-555555555555";
    h.env.storage.setItem("svc3_session", JSON.stringify({ session_id: id, list: 3, items_version: "v3-2026-12-17", sv: "v4.0-2026-12-18", seed: 42, src: "", started_at: new Date(h.env.clock.date()).toISOString(), done: false, saved: false, started: false, starts: {}, qorder: ["study_about", "decide_sources", "trace_use"] }));
    const old: EventRec[] = Array.from({ length: 3000 }, (_, i) => ev(i % 3 ? "text_select" : "visibility", i + 1, 100));
    h.env.storage.setItem("svc3_progress_" + id, JSON.stringify({ events: old, trialRows: [], A: {}, attention: null, topics: {} }));
    const s = h.load("?list=3");
    await toPractice(s); playTrial(h.env, s); s.nextFromPracticeDone(); s.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(h.env, s); settle(s, 4); }
    answerQuestionnaire(s); await tick();
    const raw = h.env.posts()[0].body, b = JSON.parse(raw);
    assert.ok(JSON.stringify(old).length > MAX_BODY);
    assert.ok(raw.length <= MAX_BODY); assert.equal(h.env.posts()[0].url, ENDPOINT);
    assert.ok(b.meta.events_dropped >= 3000, "the old low-priority events are gone");
    assert.equal(b.meta.n_events - b.events.length, b.meta.events_dropped);
    assert.ok(b.events.length > 50 && b.events.every((e: EventRec) => !LOW_EVENTS[e.type]));
    assert.equal(b.trials.length, 8); assert.equal(b.questionnaire.age, "25-34");
  });
});
