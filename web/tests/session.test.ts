import test, { afterEach, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { CONFIG } from "../src/core/config.ts";
import { BLOCK_COLS, Q_COLS, SESSION_COLS, TRIAL_COLS } from "../src/core/columns.ts";
import { buildTrials, decodeList } from "../src/core/design.ts";
import { BY_ID, ITEMS, PRACTICE } from "../src/core/items.ts";
import type { Study } from "../src/core/study.ts";
import { Env } from "./helpers/fake-env.ts";
import { answerQuestionnaire, mk, playAll, playTrial, tick, toPractice , settle } from "./helpers/drive.ts";
describe("session", () => {
  let env: Env, study: Study | null = null;
  const ENDPOINT = "https://script.test/exec";
  function setup(search = "", env_?: ConstructorParameters<typeof Env>[0]) { env = new Env(env_).install(search); return env; }
  beforeEach(() => { CONFIG.ENDPOINT_URL = ENDPOINT; CONFIG.TOPIC_KNOWLEDGE = "per_trial"; CONFIG.DEVICE_GATE = true; });
  afterEach(() => { study?.dispose(); study = null; env.uninstall(); });

  test("a full simulated session (per_trial, trace list) reaches a complete final payload", async () => {
    setup("?list=5&src=prolific");
    study = mk(env, { search: "?list=5&src=prolific" });
    const phases: string[] = [];
    study.subscribe(() => { const p = study!.getSnapshot().phase; if (phases[phases.length - 1] !== p) phases.push(p); });
    await toPractice(study);

    // the start request goes to the endpoint; a ?list= in the URL wins over the rotation of the server
    assert.equal(env.fetchCalls[0].url, ENDPOINT + "?action=start");
    const pr = study.getSnapshot();
    assert.equal(pr.trace, false, "the practice question has no panel"); assert.equal(pr.block, 0); assert.equal(pr.traceBlock, 1); assert.equal(pr.trial!.practice, true); assert.equal(pr.trialNumber, 0); assert.equal(pr.trialTotal, 8);
    assert.equal(pr.trial!.traceText, null); assert.equal(pr.trial!.answer, PRACTICE.answer.s);
    assert.deepEqual(Object.keys(pr.trial!.sources[0]).sort(), ["domain", "n", "title", "url"]);
    assert.ok(!JSON.stringify(pr).includes(PRACTICE.sources[0].text.slice(0, 40)), "source text is audit-only");
    assert.equal(pr.sessionCode.length, 8);

    playAll(env, study, 8, (i) => ({ choice: i % 3 === 0 ? "reject" : "accept", links: i % 2 === 0 ? [1, 3] : [], panel: i === 1, fam: ((i % 5) + 1) as 1 }));
    assert.equal(study.getSnapshot().phase, "questionnaire");
    answerQuestionnaire(study);
    assert.equal(study.getSnapshot().phase, "debrief");
    await tick();
    const snap = study.getSnapshot();
    assert.equal(snap.submit, "saved");
    assert.deepEqual(phases, ["consent", "loading", "instructions", "practice", "practice_done", "block_intro", "trial", "block_scale", "attention", "block_intro", "trial", "block_scale", "questionnaire", "debrief"]);

    const posts = env.posts(); assert.equal(posts.length, 1);
    assert.equal(posts[0].url, ENDPOINT); assert.equal(posts[0].init.headers["Content-Type"], "text/plain;charset=utf-8");
    const body = JSON.parse(posts[0].body);
    const m = body.meta;
    assert.equal(m.final, true); assert.equal(m.n_trials_done, 8); assert.equal(m.events_dropped, 0);
    assert.equal(m.study_version, "v4.2-2026-12-22"); assert.equal(m.items_version, "v3-2026-12-17");
    assert.equal(m.list, 5); assert.equal(m.trace_first, 1); assert.equal(m.set, 0); assert.equal(m.unsupported_group, 1); assert.equal(m.item_swap, 0);
    assert.equal(m.topic_knowledge_mode, "per_trial"); assert.equal(m.device_gate, 1); assert.equal(m.src, "prolific");
    assert.equal(m.preview, false); assert.equal(m.attention_check, 4); assert.equal(m.attention_check_ok, 1); assert.equal(m.attention_q_ok, 1);
    assert.equal(m.n_events, body.events.length);
    assert.match(m.q_open_order, /^(open_why>skip_why|skip_why>open_why)$/);
    for (const k of SESSION_COLS) if (!["received_at", "final", "window", "user_agent", "raw_json"].includes(k) && !Q_COLS.includes(k)) assert.ok(k in m || k === "session_id", "meta lacks " + k);
    assert.equal(m.user_agent, "TestAgent/1.0"); assert.equal(m.window, "1280x800");

    // trials: one per non-practice trial, columns exactly as the endpoint expects, order as designed
    const rows = body.trials;
    assert.equal(rows.length, 8);
    const plan = buildTrials(ITEMS, 5, m.seed);
    rows.forEach((r: any, i: number) => {
      assert.deepEqual(Object.keys(r), TRIAL_COLS);
      assert.equal(r.trial_index, i + 1); assert.equal(r.item, plan[i].item); assert.equal(r.supported, plan[i].supported ? 1 : 0); assert.equal(r.group, plan[i].group);
      assert.equal(r.block, i < 4 ? 1 : 2); assert.equal(r.trace, i < 4 ? 1 : 0); assert.equal(r.key, BY_ID[r.item].key); assert.equal(r.session_id, m.session_id); assert.equal(r.list, 5);
      // correctness semantics of app.js: judged against what the answer says
      const says = plan[i].supported ? r.key : (r.key === "yes" ? "no" : "yes");
      assert.equal(r.correct, ((r.decision === "accept") === (says === r.key)) ? 1 : 0);
      assert.equal(r.opened_any, i % 2 === 0 ? 1 : 0); assert.equal(r.n_link_clicks, i % 2 === 0 ? 2 : 0); assert.equal(r.link_order, i % 2 === 0 ? "1>3" : "");
      assert.equal(r.verification_success, (!plan[i].supported && r.decision === "reject" && r.opened_any) ? 1 : 0);
      assert.equal(r.familiarity, (i % 5) + 1); assert.ok(!("trust" in r), "the per-answer trust rating is gone");
      assert.equal(r.rating_ms, 2000 + (i === 1 ? 2000 : 0)); assert.equal(r.panel_expansions, i === 1 ? 1 : 0);
      assert.equal(r.panel_expanded_ms, i === 1 ? 1000 : 0); assert.equal(r.panel_expanded_a_ms, i === 1 ? 1000 : 0); assert.equal(r.panel_expanded_b_ms, 0);
      assert.equal(r.panel_before_rating, i === 1 ? 1 : 0); assert.equal(r.panel_after_rating, 0);
      assert.equal(r.trial_ms, r.rating_ms + r.step_b_ms); assert.equal(r.restarts, 0);
    });
    assert.equal(m.n_correct, rows.filter((r: any) => r.correct).length);
    assert.equal(m.n_trials_source_opened, 4); assert.equal(m.n_link_clicks, 8); assert.equal(m.n_panel_expansions, 1);
    assert.equal(m.n_unsupported_rejected, rows.filter((r: any) => !r.supported && r.decision === "reject").length);

    // questionnaire object: every column, numbers for attention_q
    assert.deepEqual(Object.keys(body.questionnaire), Q_COLS);
    assert.equal(body.questionnaire.attention_q, 2); assert.equal(body.questionnaire.age, "25-34"); assert.equal(body.questionnaire.comment, "");

    // blocks: one row per block with the eight trust items, 4 is what the test answers
    assert.equal(body.blocks.length, 2);
    body.blocks.forEach((b: any, i: number) => {
      assert.deepEqual(Object.keys(b), BLOCK_COLS);
      assert.equal(b.block, i + 1); assert.equal(b.trace, i === 0 ? 1 : 0); assert.equal(b.session_id, m.session_id); assert.equal(b.list, 5);
      for (let k = 1; k <= 8; k++) assert.equal(b["trust_" + k], 4);
      assert.ok(b.scale_ms >= 0);
    });

    // events
    const ev = body.events; const types = (t: string) => ev.filter((e: any) => e.type === t);
    assert.deepEqual(ev.map((e: any) => e.seq), ev.map((_: any, i: number) => i + 1));
    assert.equal(ev[0].type, "device"); assert.equal(ev[1].type, "session_start");
    assert.equal(types("trial_start").length, 9); assert.equal(types("trial_end").length, 9); assert.equal(types("rating_submit").length, 9);
    assert.equal(types("scale_submit").length, 2); assert.equal(types("scale_answer").length, 16);
    assert.equal(types("attention_check").length, 1); assert.equal(types("attention_check")[0].payload.ok, true);
    assert.equal(types("attention_check")[0].trial, null);
    const iAtt = ev.findIndex((e: any) => e.type === "attention_check"), iEnd4 = ev.findIndex((e: any) => e.type === "trial_end" && e.trial === 4);
    assert.ok(iEnd4 > 0 && iAtt > iEnd4); assert.equal(ev.findIndex((e: any) => e.type === "trial_start" && e.trial === 5) > iAtt, true);
    assert.equal(types("source_link_click").length, 8); assert.equal(types("source_link_click")[0].payload.via, "unknown");
    assert.equal(types("session_end").length, 1); assert.equal(types("questionnaire_submit").length, 1);
    assert.ok(types("trial_end")[1].payload.view_ms && "question" in types("trial_end")[1].payload.view_ms);
    assert.equal(ev[ev.length - 1].type, "session_end");

    // debrief data: same notion of correct as the rows, aiCorrect = supported
    assert.equal(snap.result.total, 8); assert.equal(snap.result.score, m.n_correct);
    snap.result.rows.forEach((r, i) => { assert.equal(r.index, i + 1); assert.equal(r.aiCorrect, plan[i].supported); assert.equal(r.youCorrect, rows[i].correct === 1); assert.equal(r.question, BY_ID[plan[i].item].question); });

    // storage: namespaced, nothing of the old version, the finished record is gone once the server confirmed it
    const keys = [...env.storage.m.keys()];
    assert.ok(keys.every((k) => k.startsWith("svc3_")), keys.join());
    assert.ok(!keys.some((k) => k.startsWith("svc3_final_") || k.startsWith("svc3_progress_")));
    assert.equal(JSON.parse(env.storage.getItem("svc3_session")!).saved, true);
  });

  test("the Reasoning panel is shown in one block only, whichever block comes first; the intro of each block says so", async () => {
    for (const list of [0, 1, 8, 9, 14, 15]) {
      setup("?list=" + list); study = mk(env, { search: "?list=" + list });
      await toPractice(study); const d = decodeList(list);
      playTrial(env, study); study.nextFromPracticeDone();
      const seen: boolean[] = [], opened: boolean[] = [], intro: [number, boolean][] = [];
      for (let i = 0; i < 8; i++) {
        if (study.getSnapshot().phase === "block_intro") { const sn = study.getSnapshot(); intro.push([sn.block, sn.trace]); study.startBlock(); }
        const t = study.getSnapshot().trial!;
        seen.push(t.traceText !== null); study.panelToggle(true); opened.push(study.getSnapshot().trial!.panelOpen); study.panelToggle(false);
        playTrial(env, study); settle(study);
      }
      const want = d.traceFirst ? [1, 1, 1, 1, 0, 0, 0, 0] : [0, 0, 0, 0, 1, 1, 1, 1];
      assert.deepEqual(seen.map(Number), want, "traceText, list " + list); assert.deepEqual(opened.map(Number), want, "panel toggles, list " + list);
      assert.deepEqual(intro, d.traceFirst ? [[1, true]] : [[1, false]], "the intro of block 1 (block 2 is entered through settle)");
      assert.equal(study.getSnapshot().traceBlock, d.traceFirst ? 1 : 2);
      study.dispose(); env.uninstall();
    }
  });

  test("old svc2 storage is never read", async () => {
    setup();
    env.storage.setItem("svc2_session", JSON.stringify({ session_id: "old-session", list: 1, done: true, starts: {} }));
    study = mk(env, { search: "?list=2" });
    await study.init();
    assert.equal(study.getSnapshot().phase, "consent");
    assert.notEqual(study.getSnapshot().sessionCode, "old-sess");
  });

  test("a stored session of an earlier major version is not resumed, one of the current version is", async () => {
    setup();
    const base = { session_id: "abcdef12-0000-0000-0000-000000000000", list: 1, items_version: "v3-2026-12-17", seed: 5, src: "", started_at: "2026-12-10T10:00:00.000Z", done: true, saved: true, started: true, starts: {}, qorder: ["study_about", "decide_sources", "trace_use"] };
    env.storage.setItem("svc3_session", JSON.stringify(base));
    study = mk(env, { search: "?list=2" }); await study.init();
    assert.equal(study.getSnapshot().phase, "consent", "a v3 session that was done does not block a new participant");
    assert.notEqual(study.getSnapshot().sessionCode, "abcdef12");
    study.dispose(); env.uninstall(); setup();
    env.storage.setItem("svc3_session", JSON.stringify({ ...base, sv: CONFIG.STUDY_VERSION }));
    study = mk(env, { search: "?list=2" }); await study.init();
    assert.equal(study.getSnapshot().phase, "done");
    assert.equal(study.getSnapshot().sessionCode, "abcdef12");
  });

  test("pre_task mode: topics screen with the 8 assigned topics, step A has nothing to rate, familiarity column comes from the topics", async () => {
    CONFIG.TOPIC_KNOWLEDGE = "pre_task";
    setup("?list=2");
    study = mk(env, { search: "?list=2" });
    await toPractice(study);
    playTrial(env, study);                                   // practice: nothing to rate
    assert.equal(study.getSnapshot().phase, "practice_done");
    study.nextFromPracticeDone();
    let s = study.getSnapshot();
    assert.equal(s.phase, "topics"); assert.equal(s.trace, false); assert.equal(s.topics.length, 8);
    const plan = buildTrials(ITEMS, 2, JSON.parse(env.storage.getItem("svc3_session")!).seed);
    assert.deepEqual(s.topics.map((t) => t.id), plan.map((t) => t.item));
    assert.deepEqual(s.topics.map((t) => t.topic), plan.map((t) => BY_ID[t.item].topic));
    study.startTrials(); assert.equal(study.getSnapshot().phase, "topics", "all eight topics must be rated first");
    s.topics.slice(0, 7).forEach((t, i) => study!.setTopic(t.id, ((i % 5) + 1) as 1));
    study.setTopic("nonexistent", 3); study.setTopic(s.topics[7].id, 9 as 1);
    study.startTrials(); assert.equal(study.getSnapshot().phase, "topics");
    study.setTopic(s.topics[7].id, 5);
    study.startTrials();
    assert.equal(study.getSnapshot().phase, "block_intro"); study.startBlock();
    s = study.getSnapshot();
    assert.equal(s.phase, "trial"); assert.equal(s.trial!.step, "A"); assert.equal(s.trial!.traceText !== null, plan[0].trace);
    assert.equal(s.trial!.familiarity, 1);
    study.rate("familiarity", 5);                            // ignored: familiarity was rated on the topics screen
    assert.equal(study.getSnapshot().trial!.familiarity, 1);
    assert.equal(study.getSnapshot().trial!.canUnlock, true, "nothing is left to rate in step A");
    study.unlockSources(); study.choose("reject"); study.confirm();
    for (let i = 1; i < 8; i++) { playTrial(env, study); settle(study, 2); }
    answerQuestionnaire(study);
    await tick();
    const body = JSON.parse(env.posts()[0].body);
    assert.equal(body.meta.topic_knowledge_mode, "pre_task");
    assert.equal(body.meta.attention_check, 2); assert.equal(body.meta.attention_check_ok, 0);
    assert.deepEqual(body.trials.map((r: any) => r.familiarity), plan.map((_, i) => (i === 7 ? 5 : (i % 5) + 1)));
    assert.equal(body.events.filter((e: any) => e.type === "topic_rating").length, 8, "invalid ids and values are ignored");
    assert.equal(body.questionnaire.trace_use, "to check the steps", "every participant saw the panel in one block");
  });

  test("per_trial mode: topics are not asked, familiarity needs a rating in step A", async () => {
    setup("?list=0");
    study = mk(env, { search: "?list=0" });
    await toPractice(study);
    playTrial(env, study);
    study.nextFromPracticeDone();
    assert.equal(study.getSnapshot().phase, "block_intro"); study.startBlock();
    assert.equal(study.getSnapshot().phase, "trial"); assert.deepEqual(study.getSnapshot().topics, []);
    assert.equal(study.getSnapshot().trial!.canUnlock, false);
    study.unlockSources(); assert.equal(study.getSnapshot().trial!.step, "A", "locked until the familiarity rating is set");
    study.rate("familiarity", 2); assert.equal(study.getSnapshot().trial!.canUnlock, true);
    study.unlockSources();
    study.rate("familiarity", 5); assert.equal(study.getSnapshot().trial!.familiarity, 2, "the rating is frozen in step B");
    assert.equal(study.getSnapshot().trial!.step, "B");
  });

  test("trial flow guards: choose and confirm need step B, confirm needs a choice, decision is changeable", async () => {
    setup("?list=1");
    study = mk(env, { search: "?list=1" });
    await toPractice(study);
    const s = study;
    s.choose("accept"); assert.equal(s.getSnapshot().trial!.choice, null);
    s.rate("familiarity", 3); s.confirm(); assert.equal(s.getSnapshot().phase, "practice");
    s.unlockSources(); s.confirm(); assert.equal(s.getSnapshot().phase, "practice", "no choice yet");
    assert.equal(s.getSnapshot().trial!.canConfirm, false);
    s.choose("accept"); s.choose("reject"); s.choose("accept");
    assert.equal(s.getSnapshot().trial!.canConfirm, true);
    s.confirm(); assert.equal(s.getSnapshot().phase, "practice_done");
    s.nextFromPracticeDone(); s.startBlock(); s.rate("familiarity", 1); s.unlockSources(); s.choose("accept"); s.choose("reject"); s.choose("accept"); s.confirm();
    const decisions = env.storage.getItem("svc3_progress_" + JSON.parse(env.storage.getItem("svc3_session")!).session_id);
    assert.equal(JSON.parse(decisions!).trialRows[0].decision_changes, 2);
  });

  test("snapshot is referentially stable until state changes; subscribe/unsubscribe", async () => {
    setup("?list=1");
    study = mk(env, { search: "?list=1" });
    let n = 0; const off = study.subscribe(() => { n++; });
    const a = study.getSnapshot(); assert.equal(study.getSnapshot(), a); assert.equal(a.phase, "loading");
    await study.init(); const b = study.getSnapshot();
    assert.notEqual(a, b); assert.equal(study.getSnapshot(), b); assert.ok(n >= 1);
    await study.init(); assert.equal(study.getSnapshot(), b, "init is idempotent (React StrictMode runs effects twice)");
    const before = n; off(); await study.consent(); assert.equal(n, before);
    assert.notEqual(study.getSnapshot(), b);
  });

  test("comprehension: wrong then right continues, wrong twice fails and the browser is marked done", async () => {
    setup("?list=1");
    study = mk(env, { search: "?list=1" });
    await study.init(); await study.consent();
    study.answerComprehension("a", "b");
    let s = study.getSnapshot(); assert.equal(s.phase, "instructions"); assert.deepEqual(s.comprehension, { attempt: 1, failed: true });
    study.answerComprehension("b", "b"); assert.equal(study.getSnapshot().phase, "practice");
    const ev = JSON.parse(env.storage.getItem("svc3_progress_" + JSON.parse(env.storage.getItem("svc3_session")!).session_id) ?? "{}");
    assert.ok(ev);
    study.dispose();

    setup("?list=1");   // new browser
    study = mk(env, { search: "?list=1" });
    await study.init(); await study.consent();
    study.answerComprehension("c", "a"); study.answerComprehension("b", "a");
    assert.equal(study.getSnapshot().phase, "failed");
    assert.equal(JSON.parse(env.storage.getItem("svc3_session")!).done, true);
    study.dispose();
    study = mk(env, { search: "?list=1" });          // a reload: this browser is done
    await study.init(); assert.equal(study.getSnapshot().phase, "done");
    study.dispose();
    study = mk(env, { search: "?list=1&reset" });    // ?reset starts over
    await study.init(); assert.equal(study.getSnapshot().phase, "consent");
  });

  test("start endpoint: closed study, network error falls back to a local list, list from the rotation", async () => {
    setup();
    env.handler = () => ({ ok: true, open: false });
    study = mk(env); await study.init(); await study.consent();
    assert.equal(study.getSnapshot().phase, "closed");
    study.dispose();

    setup();
    env.handler = () => { throw new Error("offline"); };
    study = mk(env); await study.init(); await study.consent();
    assert.equal(study.getSnapshot().phase, "instructions");
    const s1 = JSON.parse(env.storage.getItem("svc3_session")!); assert.ok(s1.list >= 0 && s1.list < 16);
    study.dispose();

    setup();
    env.handler = () => ({ ok: true, open: true, api: 9, list: 19 });
    study = mk(env); await study.init(); await study.consent();
    assert.equal(JSON.parse(env.storage.getItem("svc3_session")!).list, 3);
  });

  test("start endpoint of another api version (an older deployed script) keeps the study closed", async () => {
    setup();
    env.handler = () => ({ ok: true, open: true, list: 3 });   // api 6 answers without an api field
    study = mk(env); await study.init(); await study.consent();
    assert.equal(study.getSnapshot().phase, "closed");
  });

  test("src channel is stored as prolific | public | empty; preview mode sends nothing and offers the JSON", async () => {
    CONFIG.ENDPOINT_URL = "";
    for (const [q, want] of [["?src=prolific", "prolific"], ["?src=PUBLIC", "public"], ["?src=whatever", ""], ["", ""]] as const) {
      setup(q);
      study = mk(env, { search: q + (q ? "&" : "?") + "list=0" });
      await study.init(); assert.equal(JSON.parse(env.storage.getItem("svc3_session")!).src, want);
      study.dispose(); env.uninstall();
    }
    setup("?list=6");
    study = mk(env, { search: "?list=6" });
    await toPractice(study);
    playAll(env, study); answerQuestionnaire(study);
    const snap = study.getSnapshot();
    assert.equal(snap.phase, "debrief"); assert.equal(snap.submit, "preview");
    assert.equal(env.fetchCalls.length, 0, "no network in preview mode");
    study.downloadJson();
    assert.equal(env.downloads.length, 1); assert.match(env.downloads[0].download, /^responses-[0-9a-f]{8}\.json$/);
    assert.equal(JSON.parse(await (await fetchBlob(env.downloads[0].href)).text()).meta.preview, true);
  });
  async function fetchBlob(url: string): Promise<Blob> { const b = resolveObjectURL(url); assert.ok(b, "blob url resolves"); return b as unknown as Blob; }
});
