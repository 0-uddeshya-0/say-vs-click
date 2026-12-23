import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { CONFIG } from "../src/core/config.ts";
import { answerQuestionnaire, harness, playTrial, sessionOf, tick, toPractice, toTrial1 , settle } from "./helpers/drive.ts";
describe("lifecycle", () => {
  const h = harness();

  test("device gate: coarse pointer and narrow window are turned away; wide, fine pointer or gate off are not", async () => {
    h.browser("", { width: 400, coarse: true });
    let s = h.load(); await s.init();
    assert.equal(s.getSnapshot().phase, "gate");
    h.env.win.emit("pagehide", {});
    const types = JSON.parse(h.env.storage.getItem("svc3_progress_" + sessionOf(h.env).session_id)!).events.map((e: any) => e.type);
    assert.deepEqual(types.slice(0, 3), ["device", "session_start", "device_gate"]);
    await s.consent(); assert.equal(s.getSnapshot().phase, "gate", "consent is not available behind the gate");

    h.browser("", { width: 400, coarse: false }); s = h.load(); await s.init(); assert.equal(s.getSnapshot().phase, "consent");
    h.browser("", { width: 1024, coarse: true }); s = h.load(); await s.init(); assert.equal(s.getSnapshot().phase, "consent");
    h.browser("", { width: 767, coarse: true }); s = h.load(); await s.init(); assert.equal(s.getSnapshot().phase, "gate");
    h.browser("", { width: 768, coarse: true }); s = h.load(); await s.init(); assert.equal(s.getSnapshot().phase, "consent");
    CONFIG.DEVICE_GATE = false;
    h.browser("", { width: 400, coarse: true }); s = h.load(); await s.init(); assert.equal(s.getSnapshot().phase, "consent");
  });

  test("submit: three attempts, failure is reported, resend works, and the record is kept until confirmed", async () => {
    const s = await toTrial1(h, "?list=1"); const env = h.env;
    let up = false; env.handler = (url) => { if (url.includes("action=start")) return { ok: true, open: true, api: 10, list: 1 }; if (!up) return { ok: false, error: "auth" }; return { ok: true }; };
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    for (let i = 0; i < 7; i++) { playTrial(env, s); settle(s, 4); }
    answerQuestionnaire(s);
    assert.equal(s.getSnapshot().submit, "saving");
    await tick(); await tick();
    assert.equal(s.getSnapshot().submit, "failed"); assert.equal(env.posts().length, 3);
    const key = "svc3_final_" + sessionOf(env).session_id; assert.ok(env.storage.getItem(key));
    s.resend(); await tick(); assert.equal(env.posts().length, 6); assert.equal(s.getSnapshot().submit, "failed");
    up = true; s.resend(); s.resend(); await tick();
    assert.equal(s.getSnapshot().submit, "saved"); assert.equal(env.posts().length, 7, "one more attempt; resend is ignored while saving or saved");
    assert.equal(env.storage.getItem(key), null); assert.equal(sessionOf(env).saved, true);
    s.resend(); await tick(); assert.equal(env.posts().length, 7);
  });

  test("pagehide beacon: compact record (no events) once a trial is finished, nothing before; nothing in preview mode", async () => {
    const s = await toTrial1(h, "?list=1"); const env = h.env;
    env.win.emit("pagehide", { persisted: false });
    await tick(); assert.equal(env.beacons.length, 0, "no finished trial yet");
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    env.win.emit("pagehide", { persisted: true }); await tick();
    assert.equal(env.beacons.length, 1); assert.equal(env.beacons[0].url, h.env.fetchCalls[0].url.replace("?action=start", ""));
    const b = JSON.parse(env.beacons[0].body);
    assert.equal(b.meta.final, false); assert.equal(b.meta.n_trials_done, 1); assert.deepEqual(b.events, []); assert.equal(b.trials.length, 1); assert.equal(b.questionnaire, null);
    assert.ok(env.storage.getItem("svc3_progress_" + sessionOf(env).session_id), "progress is persisted on pagehide");
    CONFIG.ENDPOINT_URL = ""; env.win.emit("pagehide", {}); await tick(); assert.equal(env.beacons.length, 1);
  });

  test("pagehide after the end: the complete record (<= 60000 chars) is beaconed until the server confirmed it; too long falls back to the compact record", async () => {
    const s = await toTrial1(h, "?list=1"); const env = h.env;
    env.handler = (url) => { if (url.includes("action=start")) return { ok: true, open: true, api: 10, list: 1 }; return { ok: false }; };
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    for (let i = 0; i < 7; i++) { playTrial(env, s); settle(s, 4); }
    answerQuestionnaire(s); await tick(); await tick();
    assert.equal(s.getSnapshot().submit, "failed");
    env.win.emit("pagehide", {}); await tick();
    const full = JSON.parse(env.beacons[0].body); assert.equal(full.meta.final, true); assert.ok(full.events.length > 50);
    const key = "svc3_final_" + sessionOf(env).session_id;
    env.storage.setItem(key, JSON.stringify({ pad: "x".repeat(61000) }));
    env.win.emit("pagehide", {}); await tick();
    const compact = JSON.parse(env.beacons[1].body); assert.equal(compact.meta.final, false); assert.deepEqual(compact.events, []); assert.equal(compact.questionnaire.attention_q, 2);
  });

  test("beforeunload warns during the trials only", async () => {
    h.browser("?list=1"); const s = h.load("?list=1"); const env = h.env;
    await s.init(); let e = env.win.emit("beforeunload"); assert.equal(e.defaultPrevented, false);
    await s.consent(); s.answerComprehension("b", "b");
    e = env.win.emit("beforeunload"); assert.equal(e.defaultPrevented, true); assert.equal(e.returnValue, "");
    playTrial(env, s); s.nextFromPracticeDone(); s.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(env, s); settle(s, 4); }
    assert.equal(env.win.emit("beforeunload").defaultPrevented, false, "not in the questionnaire");
  });

  test("visibility, blur and focus are logged; hiding the tab saves the progress", async () => {
    const s = await toTrial1(h, "?list=1"); const env = h.env; void s;
    assert.equal(env.storage.getItem("svc3_progress_" + sessionOf(env).session_id), null);
    env.hide();
    assert.ok(env.storage.getItem("svc3_progress_" + sessionOf(env).session_id));
    assert.ok(JSON.parse(env.storage.getItem("svc3_progress_" + sessionOf(env).session_id)!).events.some((e: any) => e.type === "visibility"));
    env.show(); env.blur(); env.focus();
    env.win.emit("pagehide", {});
    const all = JSON.parse(env.storage.getItem("svc3_progress_" + sessionOf(env).session_id)!).events.map((e: any) => e.type);
    for (const t of ["visibility", "window_blur", "window_focus", "away_start", "away_end", "pagehide"]) assert.ok(all.includes(t), t);
  });

  test("the sets of listeners are removed on dispose", async () => {
    h.browser("?list=1"); const s = h.load("?list=1"); const env = h.env; await s.init();
    assert.ok(env.win.count("blur") === 1 && env.doc.count("visibilitychange") === 1 && env.doc.count("contextmenu") === 1);
    s.dispose();
    assert.ok(env.win.count("blur") === 0 && env.doc.count("visibilitychange") === 0 && env.doc.count("contextmenu") === 0 && env.win.count("pagehide") === 0);
    void toPractice;
  });
});
