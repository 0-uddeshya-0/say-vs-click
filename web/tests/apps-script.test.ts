import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { META_COLS, Q_COLS, SESSION_COLS, SUM_COLS, TRIAL_COLS , BLOCK_COLS } from "../src/core/columns.ts";
import { loadScript } from "./helpers/gas.ts";
import { answerQuestionnaire, harness, playTrial, tick, toPractice , settle } from "./helpers/drive.ts";
describe("apps-script", () => {
  const h = harness();

  /** A complete session through the study actions; returns the final body that was posted. */
  async function finalBody(search: string, q: Record<string, string | number> = {}): Promise<string> {
    h.browser(search); const s = h.load(search); const env = h.env;
    await toPractice(s); playTrial(env, s); s.nextFromPracticeDone(); s.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(env, s, { links: i % 2 ? [] : [2], choice: i % 3 ? "accept" : "reject", panel: i === 2 }); settle(s, 4); }
    answerQuestionnaire(s, q); await tick();
    return env.posts()[0].body;
  }

  test("column lists of the script and of the app are identical, in the same order", () => {
    const g = loadScript();
    for (const [name, ts] of [["TRIAL_COLS", TRIAL_COLS], ["BLOCK_COLS", BLOCK_COLS], ["Q_COLS", Q_COLS], ["SUM_COLS", SUM_COLS], ["META_COLS", META_COLS], ["SESSION_COLS", SESSION_COLS]] as const) {
      assert.deepEqual(g.plain(name), ts, name);
    }
    assert.equal(g.plain("SESSION_COLS").indexOf("session_id"), 1); assert.equal(g.plain("SESSION_COLS").indexOf("final"), 2);
    for (const t of ["item", "key", "decision", "link_order", "age", "open_why", "q_open_order", "topic_knowledge_mode", "src", "started_at"]) assert.ok(g.plain("TEXT_COLS").includes(t), t);
    assert.equal(g.doGet({}).api, 9);
  });

  test("a payload from the simulated session lands in the right columns of sessions, trials and events", async () => {
    const body = await finalBody("?list=5&src=public", { open_why: "12", study_about: "1/2", comment: "=1+1", trace_use: "18-24" });
    const rec = JSON.parse(body), g = loadScript();
    assert.deepEqual(g.post(body), { ok: true });

    const ses = g.sheets.get("sessions")!, trials = g.sheets.get("trials")!, events = g.sheets.get("events")!;
    assert.deepEqual([...ses.rows[0]], SESSION_COLS); assert.deepEqual([...trials.rows[0]], TRIAL_COLS);
    assert.equal(ses.rows.length, 2); assert.equal(trials.rows.length, 9); assert.equal(events.rows.length, rec.events.length + 1);
    assert.equal(g.sheets.get("trials_partial")!.rows.length, 1, "no partial rows remain");

    const cell = (name: string) => ses.rows[1][SESSION_COLS.indexOf(name)];
    assert.equal(cell("final"), "TRUE"); assert.equal(cell("session_id"), rec.meta.session_id);
    for (const k of [...META_COLS, ...SUM_COLS, "window", "user_agent"]) assert.equal(cell(k), rec.meta[k], "sessions." + k);
    for (const k of Q_COLS) {
      const want = rec.questionnaire[k];
      assert.equal(typeof cell(k), typeof want, k);
      assert.equal(typeof cell(k) === "string" ? (cell(k) as string).trim() : cell(k), want, "sessions." + k);
    }
    assert.equal(cell("open_why"), "12", "number-like text stays text"); assert.equal(cell("study_about"), "1/2"); assert.equal(cell("trace_use"), "18-24");
    assert.equal(cell("comment"), " =1+1", "text that starts with = is stored with one leading space, not as a formula");
    assert.equal(cell("attention_q"), 2); assert.equal(typeof cell("attention_q"), "number");
    assert.equal(cell("src"), "public"); assert.equal(cell("trace_first"), 1); assert.equal(cell("set"), 0); assert.equal(cell("unsupported_group"), 1); assert.equal(cell("item_swap"), 0); assert.equal(cell("device_gate"), 1);
    assert.equal(cell("started_at"), rec.meta.started_at, "time stamp stays text");
    assert.deepEqual(JSON.parse(cell("raw_json") as string).meta.session_id, rec.meta.session_id);

    rec.trials.forEach((row: Record<string, unknown>, i: number) => {
      TRIAL_COLS.forEach((k, c) => assert.equal(trials.rows[i + 1][c], row[k], "trials[" + i + "]." + k));
    });
    const blocks = g.sheets.get("blocks")!;
    assert.deepEqual([...blocks.rows[0]], BLOCK_COLS); assert.equal(blocks.rows.length, 3);
    rec.blocks.forEach((row: Record<string, unknown>, i: number) => {
      BLOCK_COLS.forEach((k, c) => assert.equal(blocks.rows[i + 1][c], row[k], "blocks[" + i + "]." + k));
    });
    events.rows.slice(1).forEach((r, i) => {
      const e = rec.events[i];
      assert.deepEqual(r.slice(0, 8), [rec.meta.session_id, e.seq, e.t, e.wall, e.trial === null ? "" : e.trial, e.item || "", e.type, e.visible]);
      assert.equal(r[8], e.payload ? JSON.stringify(e.payload) : "");
    });
    for (const r of [...ses.rows, ...trials.rows, ...events.rows]) for (const v of r) assert.ok(typeof v !== "object" || v === null, "no formula or date object was written");
  });

  test("partial record, then the final record: one session row, partial trials replaced; repeated final is a duplicate", async () => {
    const body = await finalBody("?list=2");
    const rec = JSON.parse(body), g = loadScript();
    const partial = { meta: { ...rec.meta, final: false, n_trials_done: 3, events_dropped: 0 }, trials: rec.trials.slice(0, 3), blocks: rec.blocks.slice(0, 1), questionnaire: null, events: [] };
    assert.deepEqual(g.post(JSON.stringify(partial)), { ok: true });
    const ses = g.sheets.get("sessions")!, part = g.sheets.get("trials_partial")!;
    assert.equal(ses.rows[1][SESSION_COLS.indexOf("final")], "FALSE"); assert.equal(part.rows.length, 4);
    assert.equal(g.sheets.get("blocks")!.rows.length, 2, "a finished block is stored with a partial record");
    assert.equal(ses.rows[1][SESSION_COLS.indexOf("n_trials_done")], 3); assert.equal(ses.rows[1][SESSION_COLS.indexOf("open_why")], "");
    assert.deepEqual(g.post(body), { ok: true });
    assert.equal(ses.rows.length, 2); assert.equal(ses.rows[1][SESSION_COLS.indexOf("final")], "TRUE"); assert.equal(part.rows.length, 1);
    assert.equal(g.sheets.get("trials")!.rows.length, 9); assert.equal(g.sheets.get("blocks")!.rows.length, 3, "the final record replaces the blocks of the partial one");
    assert.deepEqual(g.post(body), { ok: true, duplicate: true });
    assert.equal(g.sheets.get("trials")!.rows.length, 9); assert.equal(g.sheets.get("blocks")!.rows.length, 3);
  });

  test("start action hands out lists 0..15 in rotation, items are null, a closed study is reported", () => {
    const g = loadScript();
    const lists = Array.from({ length: 18 }, () => g.doGet({ action: "start" }));
    assert.deepEqual(lists.map((j) => j.list), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0, 1]);
    assert.ok(lists.every((j) => j.ok && j.open === true && j.items === null && j.practice === null && j.items_version === null));
    g.props.set("STUDY_OPEN", "false"); assert.deepEqual(g.doGet({ action: "start" }), { ok: true, open: false, api: 9 });
    assert.ok(lists.every((j) => j.api === 9));
  });

  test("start stays closed, without counting a participant, while a sheet still has the header of api 6", () => {
    const g = loadScript();
    g.ss.insertSheet("sessions").appendRow(["received_at", "session_id", "final", "study_version", "items_version", "list", "src"]);
    const r = g.doGet({ action: "start" });
    assert.deepEqual(r, { ok: true, open: false, api: 9, error: "sessions" });
    assert.equal(g.props.get("N_STARTED") ?? null, null, "the rotation counter did not move");
    g.sheets.delete("sessions");
    assert.equal(g.doGet({ action: "start" }).open, true);
  });

  test("sheets with the header of api 6, an oversized record and a record without session id are refused", async () => {
    const body = await finalBody("?list=1"); const g = loadScript();
    g.ss.insertSheet("sessions").appendRow(["received_at", "session_id", "final", "study_version", "items_version", "list", "src"]);
    const r = g.post(body); assert.equal(r.ok, false); assert.match(r.error, /header of the sheet "sessions" does not match/);
    const g2 = loadScript();
    assert.deepEqual(g2.post("x".repeat(300001)), { ok: false, error: "too large" });
    const rec = JSON.parse(body); delete rec.meta.session_id;
    assert.deepEqual(g2.post(JSON.stringify(rec)), { ok: false, error: "no session id" });
  });

  test("records of an earlier study version and records with a malformed blocks field are refused and write nothing", async () => {
    const rec = JSON.parse(await finalBody("?list=2")); const g = loadScript();
    for (const v of ["v2.5", "v3.0-2026-12-01", "", undefined]) {
      const old = { ...rec, meta: { ...rec.meta, study_version: v } };
      assert.deepEqual(g.post(JSON.stringify(old)), { ok: false, error: "study version" }, String(v));
    }
    assert.deepEqual(g.post(JSON.stringify({ ...rec, blocks: "x" })), { ok: false, error: "blocks" });
    assert.equal(g.sheets.size, 0, "no sheet was created by a refused record");
    assert.deepEqual(g.post(JSON.stringify(rec)), { ok: true });
  });

  test("selfTest of the script passes against the mocks", () => {
    const g = loadScript(); g.props.set("ADMIN_KEY", "x".repeat(12));
    g.get("selfTest()");
    assert.ok(g.logs.some((l) => l.includes("SELF TEST PASSED")), g.logs.join("\n"));
  });

  test("resetStudyLogs refuses without the confirmation, then empties the data sheets, resets the counter and keeps everything else", async () => {
    const body = await finalBody("?list=3"); const g = loadScript();
    g.props.set("ADMIN_KEY", "x".repeat(12)); g.doGet({ action: "start" }); g.doGet({ action: "start" });
    assert.equal(g.post(body).ok, true);
    g.ss.insertSheet("items").appendRow(["saved_at", "version", "note", "n_chunks", "json_1"]); g.sheets.get("items")!.appendRow(["t", "v1", "n", 1, JSON.stringify({ items: [], practice: null })]);
    const counts = () => ["sessions", "trials", "trials_partial", "events"].map((n) => g.sheets.get(n)?.getLastRow() ?? 0);
    const before = counts(); assert.ok(before[0] > 1 && before[1] > 1 && before[3] > 1, "test data present: " + before);
    g.get("resetStudyLogsPreview()"); assert.match(g.logs.join("\n"), /not set, resetStudyLogs will refuse/); assert.deepEqual(counts(), before, "the preview changes nothing");
    assert.throws(() => g.get("resetStudyLogs()"), /RESET_CONFIRM/); assert.deepEqual(counts(), before); assert.equal(g.copies.length, 0);
    g.props.set("RESET_CONFIRM", "reset"); g.get("resetStudyLogs()");
    for (const n of ["sessions", "trials", "events"]) assert.equal(g.sheets.get(n)!.getLastRow(), 1, n + " keeps only its header row");
    assert.ok((g.sheets.get("trials_partial")?.getLastRow() ?? 1) <= 1, "trials_partial keeps only its header row");
    assert.equal(g.props.get("N_STARTED"), "0"); assert.equal(g.props.get("RESET_CONFIRM"), ""); assert.equal(g.copies.length, 1);
    assert.equal(g.sheets.get("items")!.getLastRow(), 2, "the item sheet is untouched"); assert.equal(g.sheets.get("items")!.getRange(2, 2).getValue(), "v1"); assert.equal(g.props.get("ADMIN_KEY"), "x".repeat(12));
    const st = g.doGet({ action: "start" }); assert.equal(st.list, 0, "the first real participant gets list 0: " + JSON.stringify(st));
    assert.throws(() => g.get("resetStudyLogs()"), /RESET_CONFIRM/, "the confirmation is used up");
    // the next final record still lands in the right row after the reset
    assert.equal(g.post(body).ok, true); assert.equal(g.sheets.get("sessions")!.getLastRow(), 2);
  });

  test("the reset is not reachable through the web address", () => {
    const g = loadScript(); g.props.set("ADMIN_KEY", "x".repeat(12)); g.props.set("RESET_CONFIRM", "reset");
    assert.deepEqual(g.post(JSON.stringify({ action: "resetStudyLogs", key: "x".repeat(12) })), { ok: false, error: "unknown action" });
    assert.deepEqual(g.post(JSON.stringify({ action: "reset" })), { ok: false, error: "auth" });
    assert.equal(g.doGet({ action: "resetStudyLogs" }).service, "study endpoint"); assert.equal(g.copies.length, 0);
  });
});


describe("readable sheets and grid size", () => {
  const h = harness();
  async function body(search: string) {
    h.browser(search); const s = h.load(search); const env = h.env;
    await toPractice(s); playTrial(env, s); s.nextFromPracticeDone(); s.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(env, s, { links: i % 2 ? [] : [2], choice: i % 3 ? "accept" : "reject" }); settle(s, 4); }
    answerQuestionnaire(s); await tick();
    return env.posts()[0].body;
  }

  test("overview, answers and codebook are written from the data; numbers agree with the record", async () => {
    const rec = JSON.parse(await body("?list=0")), g = loadScript();
    assert.deepEqual(g.post(JSON.stringify(rec)), { ok: true });
    assert.equal(g.sheets.get("overview"), undefined, "a submission does not rebuild the views");
    g.get("refreshViews()");
    const ov = g.sheets.get("overview")!.rows, an = g.sheets.get("answers")!.rows;
    const row = (label: string) => ov.find((r) => String(r[0]).startsWith(label))!;
    const pct = (l: any[], f: (r: any) => boolean) => Math.round(1000 * l.filter(f).length / l.length) / 10 + " %";
    for (const [col, tr] of [[1, 1], [2, 0]]) {
      const rows = rec.trials.filter((r: any) => r.trace === tr);
      assert.equal(row("Answers with at least one source")[col], pct(rows, (r) => r.opened_any === 1));
      assert.equal(row("Contradicted answers rejected")[col], pct(rows.filter((r: any) => r.supported === 0), (r) => r.decision === "reject"));
      const b = rec.blocks.find((x: any) => x.trace === tr);
      let sum = 0; for (let i = 1; i <= 8; i++) sum += i === 6 ? 6 - b["trust_" + i] : b["trust_" + i];
      assert.equal(Number(row("Mean stated trust")[col]), Math.round(100 * sum / 8) / 100);
    }
    const head = an[0] as string[], cell = (k: string) => an[1][head.indexOf(k)];
    assert.equal(an.length, 2); assert.equal(cell("session_id"), rec.meta.session_id);
    assert.equal(cell("open_why"), "I looked when unsure"); assert.equal(cell("skip_why"), "I already knew it");
    assert.equal(cell("answers_with_source_opened"), rec.meta.n_trials_source_opened); assert.equal(cell("attention_ok"), rec.meta.attention_check_ok === 1 && rec.meta.attention_q_ok === 1 ? "yes" : "no");
    const documented = g.sheets.get("codebook")!.rows.map((r) => String(r[1]));
    for (const k of ["open_why", "skip_why", "trace_use", "study_about", "opened_any", "familiarity"]) assert.ok(documented.some((d) => d.includes(k)), k);
  });

  test("more than 1,000 event rows and more than 26 columns fit, because the grid is enlarged first", async () => {
    const rec = JSON.parse(await body("?list=1")), g = loadScript();
    for (let p = 0; p < 12; p++) assert.deepEqual(g.post(JSON.stringify({ ...rec, meta: { ...rec.meta, session_id: "p" + p + "-" + rec.meta.session_id } })), { ok: true });
    assert.ok(g.sheets.get("events")!.rows.length > 1000);
    assert.equal(g.sheets.get("sessions")!.rows.length, 13); assert.equal(g.sheets.get("trials")!.rows.length, 97);
  });

  test("setupSheets renames a sheet with an old header and leaves its rows untouched", () => {
    const g = loadScript(); const old = g.ss.insertSheet("sessions"); old.appendRow(["received_at", "session_id", "final", "decide_sources"]); old.appendRow(["x", "y", "TRUE", "z"]);
    assert.equal(g.doGet({ action: "start" }).open, false);
    g.get("setupSheets()");
    const kept = [...g.sheets.keys()].find((k) => k.startsWith("sessions_old_"))!;
    assert.equal(g.sheets.get(kept)!.rows.length, 2);
    assert.deepEqual([...g.sheets.get("sessions")!.rows[0]], SESSION_COLS);
    assert.equal(g.doGet({ action: "start" }).open, true);
  });
});

describe("questionnaire answers of someone who leaves early", () => {
  const h = harness();
  test("the partial record carries the open answers typed so far", async () => {
    h.browser("?list=1"); const s = h.load("?list=1"); const env = h.env;
    await toPractice(s); playTrial(env, s); s.nextFromPracticeDone(); s.startBlock();
    for (let i = 0; i < 8; i++) { playTrial(env, s); settle(s, 4); }
    s.setAnswer("study_about", "about sources"); s.nextPage(); s.setAnswer("open_why", "it sounded odd");
    env.win.emit("pagehide", {}); await tick();
    const last = [...env.posts().map((p) => JSON.parse(p.body)), ...env.beacons?.map((b: any) => JSON.parse(b.body)) ?? []].filter((b) => b.meta.final === false).pop();
    assert.equal(last.questionnaire.study_about, "about sources"); assert.equal(last.questionnaire.open_why, "it sounded odd");
  });
});
