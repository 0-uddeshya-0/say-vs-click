import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { CONFIG } from "../src/core/config.ts";
import { answerQuestionnaire, harness, playTrial, settle, tick, toPractice } from "./helpers/drive.ts";
describe("preview link", () => {
  const h = harness();
  test("?preview runs the whole study without any request, under its own storage keys", async () => {
    h.browser("?preview"); const s = h.load("?preview"); const env = h.env;
    await toPractice(s); playTrial(env, s); s.nextFromPracticeDone(); s.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(env, s); settle(s, 4); }
    env.win.emit("pagehide", {});
    answerQuestionnaire(s); await tick();
    assert.equal(s.getSnapshot().phase, "debrief"); assert.equal(s.getSnapshot().submit, "preview");
    assert.equal(env.fetchCalls.length, 0); assert.equal(env.beacons.length, 0);
    assert.equal(env.storage.getItem("svc3_session"), null); assert.ok(env.storage.getItem("preview_svc3_session"));
    assert.equal(CONFIG.ENDPOINT_URL, "");
  });
});
