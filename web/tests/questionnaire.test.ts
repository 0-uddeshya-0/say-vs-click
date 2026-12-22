import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { Q_COLS } from "../src/core/columns.ts";
import { OPEN_MAX, drawOpenOrder, normalize, pagesFor } from "../src/core/questionnaire.ts";
import { answerQuestionnaire, evOf, harness, playTrial, progressOf, sessionOf, tick, toPractice , settle } from "./helpers/drive.ts";
describe("questionnaire", () => {
  const h = harness();

  async function toQuestionnaire(search: string) {
    h.browser(search); const s = h.load(search); const env = h.env;
    await toPractice(s); playTrial(env, s); s.nextFromPracticeDone(); s.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(env, s); settle(s, 4); }
    assert.equal(s.getSnapshot().phase, "questionnaire");
    return s;
  }

  test("pages: study_about alone first, then the two why-questions in the stored order and the panel question, then the closed items", () => {
    assert.deepEqual(pagesFor(["skip_why", "open_why"]), [
      ["study_about"], ["skip_why", "open_why", "trace_use"], ["habit_check", "ai_use", "attention_q"], ["age", "education", "english", "comment"]]);
    const orders = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) { const o = drawOpenOrder(seed); assert.deepEqual([...o].sort(), ["open_why", "skip_why"]); assert.deepEqual(drawOpenOrder(seed), o); orders.add(o.join()); }
    assert.equal(orders.size, 2, "both orders occur");
  });

  test("snapshot.questionnaire: page is 1-based, fields are the names of the current page, order stored in the session", async () => {
    const s = await toQuestionnaire("?list=1");
    let q = s.getSnapshot().questionnaire;
    assert.equal(q.page, 1); assert.equal(q.pages, 4); assert.deepEqual(q.fields, ["study_about"]);
    assert.deepEqual(q.answers, {}); assert.deepEqual(q.missing, []);
    s.nextPage();
    assert.deepEqual(s.getSnapshot().questionnaire.missing, ["study_about"]);
    assert.equal(s.getSnapshot().questionnaire.page, 1, "no advance with required fields missing");
    s.setAnswer("study_about", "x"); s.nextPage();
    q = s.getSnapshot().questionnaire;
    assert.deepEqual(q.fields.slice(0, 2), sessionOf(h.env).qorder); assert.equal(q.fields[2], "trace_use");
  });

  test("every participant is asked about the Reasoning panel, whichever block showed it", async () => {
    for (const list of [0, 1]) {
      const s = await toQuestionnaire("?list=" + list);
      s.setAnswer("study_about", "x"); s.nextPage();
      assert.ok(s.getSnapshot().questionnaire.fields.includes("trace_use"));
      s.setAnswer("trace_use", "y"); assert.equal(s.getSnapshot().questionnaire.answers.trace_use, "y");
    }
  });

  test("required rules: closed items required, open items required except comment, white space does not count, missing clears per field", async () => {
    const s = await toQuestionnaire("?list=1");
    const miss = () => s.getSnapshot().questionnaire.missing.slice().sort();
    s.setAnswer("study_about", "text"); s.nextPage();
    s.setAnswer("open_why", "   "); s.nextPage();
    assert.deepEqual(miss(), ["open_why", "skip_why", "trace_use"]);
    s.setAnswer("trace_use", "plenty"); s.setAnswer("skip_why", "knew it"); assert.deepEqual(miss(), ["open_why"]);
    s.setAnswer("open_why", "ok"); assert.deepEqual(miss(), []);
    s.nextPage(); s.nextPage(); assert.deepEqual(miss(), ["ai_use", "attention_q", "habit_check"]);
    s.prevPage(); assert.equal(s.getSnapshot().questionnaire.page, 2); assert.deepEqual(miss(), []);
    s.nextPage(); s.setAnswer("habit_check", "often"); s.setAnswer("ai_use", "weekly");
    s.nextPage(); assert.deepEqual(miss(), ["attention_q"]);
    s.setAnswer("attention_q", 2); s.nextPage(); assert.equal(s.getSnapshot().questionnaire.page, 4);
    s.nextPage(); assert.deepEqual(miss(), ["age", "education", "english"]);
    s.setAnswer("age", "35-44"); s.setAnswer("education", "bachelor"); assert.deepEqual(miss(), ["english"]);
    assert.equal(s.getSnapshot().phase, "questionnaire");
    s.setAnswer("english", "native"); s.nextPage();
    assert.equal(s.getSnapshot().phase, "debrief", "comment stays optional");
  });

  test("values: only the stored option values are accepted; attention_q is a number 1..5; open text is capped", async () => {
    const s = await toQuestionnaire("?list=1");
    const a = () => s.getSnapshot().questionnaire.answers;
    s.setAnswer("age", "99"); s.setAnswer("habit_check", "sometimes "); s.setAnswer("attention_q", 6); s.setAnswer("attention_q", "x"); s.setAnswer("attention_q", 2.5);
    s.setAnswer("nonsense", "x"); s.setAnswer("comment", ["a"]); s.setAnswer("english", 3);
    assert.deepEqual(a(), {});
    s.setAnswer("attention_q", 4); s.setAnswer("age", "65+"); s.setAnswer("lookup", "several");
    assert.equal(a().lookup, undefined, "removed field is ignored");
    s.setAnswer("study_about", "x".repeat(OPEN_MAX + 50));
    assert.equal(a().attention_q, 4); assert.equal(typeof a().attention_q, "number"); assert.equal(a().age, "65+");
    assert.equal((a().study_about as string).length, OPEN_MAX);
    assert.equal(normalize("attention_q", "5"), 5);
    for (const [f, vals] of Object.entries({ habit_check: ["never", "rarely", "sometimes", "often", "always"], ai_use: ["never", "lt_monthly", "monthly", "weekly", "daily"], age: ["18-24", "25-34", "35-44", "45-54", "55-64", "65+", "na"], education: ["secondary", "vocational", "bachelor", "master", "doctorate", "other", "na"],
      english: ["basic", "intermediate", "advanced", "native"] })) for (const v of vals) assert.equal(normalize(f, v), v, f + ":" + v);
  });

  test("open answers are never written into the events (field name and length only); closed answers are", async () => {
    const s = await toQuestionnaire("?list=1");
    const secret = "my very private reflection 8f3a";
    for (let n = 1; n <= secret.length; n++) s.setAnswer("study_about", secret.slice(0, n));   // typing, one call per key
    s.setAnswer("comment", secret); s.setAnswer("habit_check", "often"); s.setAnswer("open_why", "sd"); s.setAnswer("trace_use", "tu");
    s.nextPage();
    h.env.win.emit("pagehide", {});
    const raw = JSON.stringify(progressOf(h.env).events);
    assert.ok(!raw.includes("private reflection"));
    const qa = evOf(h.env, "q_answer");
    assert.ok(qa.every((e) => (e.payload.field === "habit_check" ? e.payload.value === "often" : "chars" in e.payload && !("value" in e.payload))));
    assert.ok(qa.filter((e) => e.payload.field === "study_about").length < secret.length / 2, "typing does not log every key");
    assert.equal(qa.filter((e) => e.payload.field === "study_about").pop()!.payload.chars, secret.length);
    assert.equal(qa.find((e) => e.payload.field === "comment")!.payload.chars, secret.length);
  });

  test("final questionnaire record: trimmed texts, numbers for attention_q, '' for an empty field, attention_q_ok", async () => {
    const s = await toQuestionnaire("?list=0");
    answerQuestionnaire(s, { open_why: "  padded  ", attention_q: 5, comment: "" });
    await tick();
    const body = JSON.parse(h.env.posts()[0].body);
    assert.deepEqual(Object.keys(body.questionnaire), Q_COLS);
    assert.equal(body.questionnaire.open_why, "padded"); assert.equal(body.questionnaire.trace_use, "to check the steps"); assert.equal(body.questionnaire.comment, "");
    assert.equal(body.questionnaire.attention_q, 5); assert.equal(body.meta.attention_q_ok, 0);
    assert.equal(body.events.filter((e: any) => e.type === "questionnaire_submit").length, 1);
  });

  test("answers outside the questionnaire phase are ignored", async () => {
    h.browser("?list=1"); const s = h.load("?list=1"); await s.init();
    s.setAnswer("age", "18-24"); s.nextPage(); s.prevPage();
    assert.deepEqual(s.getSnapshot().questionnaire.answers, {});
  });
});
