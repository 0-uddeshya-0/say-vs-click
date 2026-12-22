import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { CONFIG } from "../src/core/config.ts";
import { answerQuestionnaire, evOf, harness, playTrial, progressOf, sessionOf, tick, toPractice, toTrial1 , settle } from "./helpers/drive.ts";
describe("recovery", () => {
  const h = harness();
  const click = (extra: Record<string, unknown> = {}) => ({ type: "click", detail: 1, button: 0, ...extra });

  /** Closes the page the way a reload does: the tab is hidden (progress is saved), listeners disappear. */
  function reload(search: string) { h.env.hide(); h.study!.dispose(); h.env.show(); return h.load(search); }

  test("reload after one finished trial: resume, continue at the next trial, restarts 1 and then 2", async () => {
    const S = "?list=1";
    const s1 = await toTrial1(h, S); const env = h.env;
    playTrial(env, s1, { links: [1] });                                                       // trial 1 finished (row 0)
    // trial 2 (index 2) in progress
    s1.lockedChipClick(1); s1.lockedChipClick(2);
    s1.panelToggle(true); env.clock.advance(1000); s1.panelToggle(false);
    s1.rate("familiarity", 3); 
    s1.panelToggle(true); env.clock.advance(400); s1.panelToggle(false);
    s1.unlockSources();
    s1.sourceLink(2, click(), "click"); env.clock.advance(800); env.blur(); env.clock.advance(5000); env.focus();
    s1.sourceLink(3, click({ ctrlKey: true }), "click");
    s1.sourceLink(3, { type: "contextmenu", target: null }, "contextmenu");
    env.clock.advance(300); env.blur(); env.clock.advance(2000); env.focus();
    const idBefore = sessionOf(env).session_id;

    const s2 = reload(S); await s2.init();
    assert.equal(s2.getSnapshot().phase, "resume"); assert.deepEqual(s2.getSnapshot().resume, { done: 1, total: 8 });
    assert.equal(s2.getSnapshot().sessionCode, idBefore.slice(0, 8));
    assert.equal(env.fetchCalls.filter((c) => c.url.includes("action=start")).length, 1, "no second list is drawn after a reload");
    s2.continueSession();
    let snap = s2.getSnapshot();
    assert.equal(snap.phase, "trial"); assert.equal(snap.trialNumber, 2); assert.equal(snap.trial!.step, "A");
    assert.equal(snap.trial!.familiarity, null, "the rating starts again after a reload"); assert.equal(snap.trial!.panelOpen, false);
    // finish trial 2 in the new page
    s2.lockedChipClick(1);
    s2.panelToggle(true); env.clock.advance(250); s2.panelToggle(false);
    s2.rate("familiarity", 4); s2.unlockSources();
    s2.sourceLink(1, click(), "click"); s2.choose("accept"); s2.confirm();
    const row = progressOf(env).trialRows[1];
    assert.equal(row.trial_index, 2); assert.equal(row.restarts, 1);
    assert.equal(row.n_chip_locked_clicks, 3);
    assert.equal(row.panel_expansions, 3); assert.equal(row.panel_expanded_a_ms, 1000 + 400 + 250);
    assert.equal(row.panel_before_rating, 1); assert.equal(row.panel_after_rating, 1);
    assert.equal(row.n_link_clicks, 3); assert.equal(row.link_order, "2>3>1"); assert.equal(row.n_link_menu, 1); assert.equal(row.n_links_distinct, 3);
    assert.equal(row.away_ms, 7000); assert.equal(row.link_away_ms, 7000); assert.equal(row.n_away, 2);
    assert.equal(row.familiarity, 4);
    assert.equal(evOf(env, "trial_restart").length, 1);

    // a second reload in trial 3 gives restarts 2 for that trial only
    s2.rate("familiarity", 1);
    const s3 = reload(S); await s3.init(); s3.continueSession();
    assert.equal(s3.getSnapshot().trialNumber, 3);
    const s4 = reload(S); await s4.init(); s4.continueSession();
    s4.rate("familiarity", 1); s4.unlockSources(); s4.choose("reject"); s4.confirm();
    assert.equal(progressOf(env).trialRows[2].restarts, 2);
    assert.equal(progressOf(env).trialRows[1].restarts, 1);
    const seqs = progressOf(env).events.map((e: any) => e.seq);
    assert.deepEqual(seqs, seqs.map((_: number, i: number) => i + 1), "seq continues across page loads");
    assert.equal(progressOf(env).events.filter((e: any) => e.type === "resume").length, 6, "shown + continued, three times");
  });

  test("reload during the practice trial or the instructions starts the flow again, without drawing a new list", async () => {
    h.browser("?list=3"); const s1 = h.load("?list=3");
    await toPractice(s1);
    const s2 = reload("?list=3"); await s2.init();
    assert.equal(s2.getSnapshot().phase, "consent");
    await s2.consent(); assert.equal(s2.getSnapshot().phase, "instructions");
    assert.equal(h.env.fetchCalls.filter((c) => c.url.includes("action=start")).length, 1);
    s2.answerComprehension("b", "b"); assert.equal(s2.getSnapshot().phase, "practice");
    assert.equal(sessionOf(h.env).list, 3);
  });

  test("reload after trial 4: the trust scale, then the attention check, are asked once each; the block 2 intro follows", async () => {
    const S = "?list=4";
    h.browser(S); const s1 = h.load(S); const env = h.env;
    await toPractice(s1); playTrial(env, s1); s1.nextFromPracticeDone(); s1.startBlock();
    for (let i = 0; i < 4; i++) playTrial(env, s1);
    assert.equal(s1.getSnapshot().phase, "block_scale");
    s1.setScale(0, 5); s1.setScale(1, 4);                       // a half answered scale is not kept over a reload
    const s2 = reload(S); await s2.init();
    assert.deepEqual(s2.getSnapshot().resume, { done: 4, total: 8 });
    s2.continueSession(); assert.equal(s2.getSnapshot().phase, "block_scale"); assert.equal(s2.getSnapshot().scale.block, 1);
    assert.deepEqual(s2.getSnapshot().scale.answers, [null, null, null, null, null, null, null, null]);
    s2.submitScale(); assert.equal(s2.getSnapshot().phase, "block_scale", "all eight items must be answered");
    for (let i = 0; i < 8; i++) s2.setScale(i, ((i % 5) + 1) as 1);
    s2.setScale(3, 9 as 1); s2.setScale(8, 3); assert.deepEqual(s2.getSnapshot().scale.answers, [1, 2, 3, 4, 5, 1, 2, 3]);
    s2.submitScale();
    assert.equal(s2.getSnapshot().phase, "attention");
    assert.deepEqual(progressOf(env).blocks.map((b: any) => [b.block, b.trace, b.trust_1, b.trust_5, b.trust_8]), [[1, 0, 1, 5, 3]], "list 4 shows the panel in block 2");
    const s3 = reload(S); await s3.init(); s3.continueSession();
    assert.equal(s3.getSnapshot().phase, "attention", "the scale is not asked again");
    assert.deepEqual(s3.getSnapshot().attention.options.map((o) => o.v), [1, 2, 3, 4, 5]);
    assert.match(s3.getSnapshot().attention.prompt, /Somewhat agree/);
    s3.answerAttention(0); s3.answerAttention(6); assert.equal(s3.getSnapshot().phase, "attention");
    s3.answerAttention(3);
    assert.equal(s3.getSnapshot().phase, "block_intro"); assert.equal(s3.getSnapshot().block, 2); assert.equal(s3.getSnapshot().trace, true); assert.equal(s3.getSnapshot().attention.value, 3);
    const s4 = reload(S); await s4.init(); s4.continueSession();
    assert.equal(s4.getSnapshot().phase, "block_intro", "attention and scale are not asked again"); assert.equal(s4.getSnapshot().attention.value, 3);
    s4.startBlock(); assert.equal(s4.getSnapshot().phase, "trial"); assert.equal(s4.getSnapshot().trialNumber, 5);
    s4.answerAttention(4); assert.equal(s4.getSnapshot().attention.value, 3, "answered once; later calls are ignored");
    const att = evOf(env, "attention_check"); assert.equal(att.length, 1); assert.equal(att[0].payload.ok, false); assert.equal(att[0].payload.after_trial, 4);
  });

  test("reload in the questionnaire keeps the answers and the stored order of the open questions; the final record holds both page loads", async () => {
    const S = "?list=7";
    h.browser(S); const s1 = h.load(S); const env = h.env;
    await toPractice(s1); playTrial(env, s1); s1.nextFromPracticeDone(); s1.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(env, s1); settle(s1, 4); }
    assert.equal(s1.getSnapshot().phase, "questionnaire");
    const fields1 = s1.getSnapshot().questionnaire.fields;
    s1.setAnswer(fields1[0], "first answer");
    const s2 = reload(S); await s2.init();
    assert.deepEqual(s2.getSnapshot().resume, { done: 8, total: 8 });
    s2.continueSession();
    const q = s2.getSnapshot().questionnaire;
    assert.equal(q.page, 1); assert.deepEqual(q.fields, fields1); assert.equal(q.answers[fields1[0]], "first answer");
    answerQuestionnaire(s2, { [fields1[0]]: "first answer" });
    await tick();
    const body = JSON.parse(env.posts()[0].body);
    assert.equal(body.trials.length, 8); assert.equal(body.meta.n_trials_done, 8);
    assert.equal(body.events.filter((e: any) => e.type === "device").length, 2);
  });

  test("the finished record that was never confirmed is sent again at the next visit", async () => {
    const S = "?list=2";
    h.browser(S); const s1 = h.load(S); const env = h.env;
    env.handler = (url) => { if (url.includes("action=start")) return { ok: true, open: true, api: 9, list: 2 }; throw new Error("server down"); };
    await toPractice(s1); playTrial(env, s1); s1.nextFromPracticeDone(); s1.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(env, s1); settle(s1, 4); }
    answerQuestionnaire(s1); await tick(); await tick();
    assert.equal(s1.getSnapshot().submit, "failed"); assert.equal(env.posts().length, 3, "three attempts");
    assert.ok(env.storage.getItem("svc3_final_" + sessionOf(env).session_id));
    // next visit
    env.handler = () => ({ ok: true });
    const s2 = reload(S); await s2.init(); await tick();
    assert.equal(s2.getSnapshot().phase, "done");
    assert.equal(env.posts().length, 4); assert.equal(JSON.parse(env.posts()[3].body).meta.final, true);
    assert.equal(sessionOf(env).saved, true); assert.equal(env.storage.getItem("svc3_final_" + sessionOf(env).session_id), null);
  });

  test("pre_task: the topic ratings survive a reload, the next trial shows the stored familiarity and the attention check is not repeated", async () => {
    CONFIG.TOPIC_KNOWLEDGE = "pre_task";
    const S = "?list=6";
    h.browser(S); const s1 = h.load(S); const env = h.env;
    await toPractice(s1); playTrial(env, s1); s1.nextFromPracticeDone();
    s1.getSnapshot().topics.forEach((t, i) => s1.setTopic(t.id, ((i % 5) + 1) as 1));
    const want = s1.getSnapshot().topics.map((t) => t.value);
    s1.startTrials(); s1.startBlock(); playTrial(env, s1);
    const s2 = reload(S); await s2.init(); s2.continueSession(); s2.startBlock();
    assert.equal(s2.getSnapshot().trialNumber, 2); assert.equal(s2.getSnapshot().trial!.familiarity, want[1]);
    assert.deepEqual(s2.getSnapshot().topics.map((t) => t.value), want);
    playTrial(env, s2);
    assert.equal(progressOf(env).trialRows.map((r: any) => r.familiarity).join(), want.slice(0, 2).join());
  });

  test("new browser state does not see another session's progress", async () => {
    h.browser("?list=1"); const s1 = h.load("?list=1");
    await toPractice(s1); playTrial(h.env, s1); s1.nextFromPracticeDone(); s1.startBlock(); playTrial(h.env, s1);
    h.browser("?list=1");                                  // another browser: empty storage
    const s2 = h.load("?list=1"); await s2.init();
    assert.equal(s2.getSnapshot().phase, "consent"); assert.equal(s2.getSnapshot().resume.done, 0);
  });
});
