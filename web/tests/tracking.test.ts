import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { FakeEl, FakeIO } from "./helpers/fake-env.ts";
import { evOf, harness, progressOf, tick, toPractice, toTrial1 } from "./helpers/drive.ts";
describe("tracking", () => {
  const h = harness();
  const click = (extra: Record<string, unknown> = {}) => ({ type: "click", detail: 1, button: 0, ...extra });
  /** Events of the running study; pagehide persists them, then they are read from storage. */
  function events(type: string) { h.env.win.emit("pagehide", { persisted: false }); return evOf(h.env, type); }

  test("no source link before the question is sent; the finished answer is logged once", async () => {
    const s = await toTrial1(h, "?list=1");
    s.sourceLink(1, click(), "click"); s.answerShown();
    assert.equal(events("source_link_click").length, 0, "no link in step A");
    s.rate("familiarity", 3); s.unlockSources();
    h.env.clock.advance(2000); s.answerShown(); h.env.clock.advance(700); s.answerShown();
    s.choose("accept"); s.confirm();
    const row = progressOf(h.env).trialRows[0];
    assert.equal(row.answer_ms, 2000); assert.equal(row.decide_ms, 700); assert.equal(row.step_b_ms, 2700);
    assert.equal(row.opened_any, 0); assert.equal(evOf(h.env, "answer_shown").filter((e) => e.trial === 1).length, 1);
  });

  test("link clicks: click, modified click, middle click, context menu; counted like the reader link of app.js", async () => {
    const s = await toTrial1(h, "?list=1");
    s.rate("familiarity", 3); s.unlockSources();
    const doc = h.env.doc;
    doc.emit("pointerdown", { pointerType: "mouse" });
    s.sourceLink(1, click(), "click");
    s.sourceLink(2, click({ ctrlKey: true }), "click");
    s.sourceLink(2, click({ metaKey: true }), "click");
    s.sourceLink(3, click({ shiftKey: true }), "click");
    s.sourceLink(1, { type: "auxclick", button: 1 }, "auxclick");
    s.sourceLink(1, { type: "auxclick", button: 2 }, "auxclick");   // right button: not a click
    s.sourceLink(3, click({ detail: 0 }), "click");                  // Enter on a focused link
    s.sourceLink(9, click(), "click");                               // unknown source
    const menu = { type: "contextmenu", target: new FakeEl("sources") };
    s.sourceLink(2, menu, "contextmenu");
    doc.dispatch(menu);                                   // the same event reaches the document: logged once
    doc.emit("contextmenu", { target: new FakeEl("answer", new FakeEl("question")) });
    const links = events("source_link_click");
    assert.deepEqual(links.map((e) => [e.payload.source, e.payload.how, e.payload.via]),
      [[1, "click", "mouse"], [2, "modified_click", "mouse"], [2, "modified_click", "mouse"], [3, "modified_click", "mouse"], [1, "middle_click", "mouse"], [3, "click", "keyboard"]]);
    assert.ok(links.every((e) => e.payload.step === "B" && /^https:\/\/en\.wikipedia\.org\//.test(e.payload.url)));
    assert.equal(evOf(h.env, "source_link_contextmenu").length, 1);
    const cm = evOf(h.env, "contextmenu"); assert.equal(cm.length, 1); assert.equal(cm[0].payload.area, "answer");
    s.choose("accept"); s.confirm();
    const row = progressOf(h.env).trialRows[0];
    assert.equal(row.n_link_clicks, 6); assert.equal(row.n_links_distinct, 3); assert.equal(row.link_order, "1>2>2>3>1>3"); assert.equal(row.n_link_menu, 1); assert.equal(row.opened_any, 1);
  });

  test("exposure: first_seen_ms of a trial starts from nothing, not from what was visible in the trial before", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    const q = new FakeEl("question");
    s.observeArea("question", q as unknown as Element);
    FakeIO.all.filter((o) => !o.disconnected).find((o) => o.els.has(q))!.report(q, true);
    env.clock.advance(500);
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();   // question still reported visible
    s.observeArea("question", null);
    assert.equal(s.getSnapshot().phase, "trial");
    env.clock.advance(300);
    const q2 = new FakeEl("question");
    s.observeArea("question", q2 as unknown as Element);
    FakeIO.all.filter((o) => !o.disconnected).find((o) => o.els.has(q2))!.report(q2, true);
    env.clock.advance(200);
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    const ends = evOf(env, "trial_end");
    const last = ends[ends.length - 1];
    assert.equal(last.trial, 2);
    assert.equal(last.payload.first_seen_ms.question, 300, "seen from 300 ms into trial 2, not from 0");
    assert.equal(last.payload.view_ms.question, 200);
  });



  test("right click on a source: counted as a menu use and the next absence is attributed to that source", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    s.rate("familiarity", 3); s.unlockSources();
    s.sourceLink(2, { type: "contextmenu", target: new FakeEl("sources") }, "contextmenu");
    env.clock.advance(15000); env.hide(); env.clock.advance(9000); env.show();
    const start = events("away_start").pop()!, end = evOf(env, "away_end").pop()!;
    assert.equal(start.payload.after_link, 2); assert.equal(end.payload.ms, 9000);
    s.choose("reject"); s.confirm();
    const row = progressOf(env).trialRows[0];
    assert.equal(row.n_link_menu, 1); assert.equal(row.n_link_clicks, 0); assert.equal(row.link_away_ms, 9000);
  });

  test("away after a link click: within 2 s it belongs to the article; later it does not; modified clicks are sticky", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    s.rate("familiarity", 3); s.unlockSources();
    // plain click, window blurs 1.9 s later, back after 30 s
    s.sourceLink(2, click(), "click"); env.clock.advance(1900); env.blur(); env.clock.advance(30000); env.focus();
    // plain click, blur at 2.0 s: too late
    env.clock.advance(500); s.sourceLink(1, click(), "click"); env.clock.advance(2000); env.blur(); env.clock.advance(4000); env.focus();
    // ctrl click, the absence comes much later via a hidden tab: sticky; the second absence is not attributed
    env.clock.advance(500); s.sourceLink(3, click({ ctrlKey: true }), "click"); env.clock.advance(20000); env.hide(); env.clock.advance(7000); env.show();
    env.clock.advance(100); env.blur(); env.clock.advance(1000); env.focus();
    const starts = events("away_start"), ends = evOf(env, "away_end"), ret = evOf(env, "source_link_return");
    assert.deepEqual(starts.map((e) => e.payload.after_link), [2, null, 3, null]);
    assert.deepEqual(ends.map((e) => [e.payload.ms, e.payload.after_link]), [[30000, 2], [4000, null], [7000, 3], [1000, null]]);
    assert.deepEqual(ret.map((e) => [e.payload.source, e.payload.away_ms]), [[2, 30000], [3, 7000]]);
    s.choose("reject"); s.confirm();
    const row = progressOf(env).trialRows[0];
    assert.equal(row.away_ms, 42000); assert.equal(row.n_away, 4); assert.equal(row.link_away_ms, 37000);
  });

  test("away between trials is logged but belongs to no trial; a sticky link click does not leak past the end of its trial", async () => {
    h.browser("?list=1"); const s = h.load("?list=1"); const { env } = h;
    await toPractice(s);
    s.rate("familiarity", 3); s.unlockSources();
    s.sourceLink(1, click({ ctrlKey: true }), "click");   // sticky click, but the trial ends before any absence
    s.choose("accept"); s.confirm();
    assert.equal(s.getSnapshot().phase, "practice_done");
    env.clock.advance(5000); env.blur(); env.clock.advance(3000); env.focus();
    const ends = events("away_end"); assert.equal(ends.length, 1); assert.equal(ends[0].payload.after_link, null); assert.equal(ends[0].trial, null);
    s.nextFromPracticeDone(); s.startBlock(); s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    assert.equal(progressOf(env).trialRows[0].away_ms, 0);
  });

  test("panel: expansions and time open while visible and focused; an open panel is closed in the record on pagehide", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    s.panelToggle(true); assert.equal(s.getSnapshot().trial!.panelOpen, false, "no panel on the familiarity page");
    s.rate("familiarity", 3); s.unlockSources();
    s.panelToggle(true); s.panelToggle(true);
    env.clock.advance(1000); env.blur(); env.clock.advance(4000); env.focus(); s.panelToggle(false); s.panelToggle(false);
    s.panelToggle(true); env.clock.advance(300); env.hide(); env.clock.advance(9000); env.show(); env.clock.advance(200);
    env.win.emit("pagehide", { persisted: false });
    s.panelToggle(false); s.choose("accept"); s.confirm();
    const row = progressOf(env).trialRows[0];
    assert.equal(row.panel_expansions, 2); assert.equal(row.panel_expanded_ms, 1500);
    assert.deepEqual(evOf(env, "panel_collapse").filter((e) => e.trial === 1).slice(0, 2).map((e) => [e.payload.ms, e.payload.via]), [[1000, undefined], [500, "unload"]]);
  });

  test("no Reasoning panel in the no-trace condition: toggles are ignored, traceText is null", async () => {
    const s = await toTrial1(h, "?list=0");
    assert.equal(s.getSnapshot().trace, false); assert.equal(s.getSnapshot().trial!.traceText, null);
    s.panelToggle(true); assert.equal(s.getSnapshot().trial!.panelOpen, false);
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    const row = progressOf(h.env).trialRows[0];
    assert.deepEqual([row.panel_expansions, row.panel_expanded_ms], [0, 0]);
  });

  test("trace condition shows the trace text of the shown variant (unsupported variant for the unsupported group)", async () => {
    const s = await toTrial1(h, "?list=1");
    const t = s.getSnapshot().trial!;
    assert.equal(typeof t.traceText, "string");
    assert.ok(t.answer.length > 10 && t.question.endsWith("?"));
  });

  test("exposure: content areas are measured against the scroll root, dock areas against the viewport", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    const root = new FakeEl("root"), q = new FakeEl("question"), r = new FakeEl("rating");
    s.observeArea("question", q as unknown as Element); s.observeArea("rating", r as unknown as Element);
    s.observeRoot(root as unknown as Element);
    const live = FakeIO.all.filter((o) => !o.disconnected);
    const content = live.find((o) => o.els.has(q)), dock = live.find((o) => o.els.has(r));
    assert.ok(content && dock && content !== dock, "two observers");
    assert.equal(content!.root, root, "content observer clipped by the scroll container");
    assert.equal(dock!.root, null, "dock observer uses the viewport");
    env.clock.advance(400); content!.report(q, true); dock!.report(r, true);
    env.clock.advance(1000);
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    const end = evOf(env, "trial_end").pop()!;
    assert.equal(end.payload.view_ms.question, 1000); assert.equal(end.payload.view_ms.rating, 1000);
    s.observeRoot(null);
  });

  test("exposure: observeArea measures time in view while visible and focused; null removes the observer", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    const q = new FakeEl("question"), a = new FakeEl("answer");
    s.observeArea("question", q as unknown as Element); s.observeArea("answer", a as unknown as Element);
    const io = FakeIO.all[0]; assert.equal(io.els.size, 2);
    env.clock.advance(300); io.report(q, true);
    env.clock.advance(1000); io.report(a, true);
    env.clock.advance(2000); env.blur(); env.clock.advance(5000); env.focus();
    env.clock.advance(500); io.report(a, false);
    env.clock.advance(100); s.observeArea("question", null);
    assert.equal(io.els.size, 1, "removed on unmount");
    s.observeArea("question", null); s.observeArea("nonsense" as "question", q as unknown as Element);
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    const end = evOf(env, "trial_end").pop()!;
    assert.equal(end.payload.view_ms.question, 1000 + 2000 + 500 + 100 - 0 + 0, "question: from 300 ms on, minus the blurred 5 s");
    assert.equal(end.payload.view_ms.answer, 2000 + 500);
    assert.equal(end.payload.view_ms.trace, 0);
    assert.equal(end.payload.first_seen_ms.question, 300); assert.equal(end.payload.first_seen_ms.answer, 1300);
  });

  test("selection, copy and context menu are logged with the area, never the text; viewport, zoom, connectivity, errors", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    const el = new FakeEl("trace", new FakeEl("panel"));
    env.doc.selection = { isCollapsed: false, toString: () => "some selected words", anchorNode: el };
    env.doc.emit("selectionchange"); env.doc.emit("copy"); env.doc.emit("contextmenu", { target: new FakeEl(null) });
    env.win.emit("online"); env.win.emit("offline"); env.win.emit("pageshow", { persisted: true });
    env.win.emit("error", { filename: "https://study.test/assets/app.js?x=1#y", message: "boom at https://x.test/a", lineno: 7 });
    env.win.emit("error", { filename: "chrome-extension://abc/inject.js", message: "foreign" });
    env.win.emit("unhandledrejection", { reason: new Error("nope") });
    env.win.innerWidth = 700; env.win.emit("resize");
    env.win.visualViewport = null;
    await new Promise((r) => setTimeout(r, 800));
    assert.deepEqual(events("text_select").map((e) => e.payload), [{ area: "trace", chars: 19 }]);
    assert.deepEqual(evOf(env, "copy")[0].payload, { area: "trace", chars: 19 });
    assert.equal(evOf(env, "contextmenu")[0].payload.area, "other");
    assert.deepEqual(evOf(env, "connectivity").map((e) => e.payload.online), [true, false]);
    assert.equal(evOf(env, "pageshow").length, 1);
    const errs = evOf(env, "client_error");
    assert.equal(errs.length, 2); assert.equal(errs[0].payload.src, "app.js:7"); assert.equal(errs[0].payload.message, "boom at [url]"); assert.equal(errs[1].payload.kind, "rejection");
    assert.deepEqual(evOf(env, "viewport")[0].payload, { w: 700, h: 800, orient: "portrait" });
    assert.ok(!JSON.stringify(progressOf(env).events).includes("some selected words"));
    assert.equal(evOf(env, "device")[0].payload.vw, 1280);
    void s; await tick();
  });

  test("scroll: page_scroll_max in trial_end", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    env.win.scrollY = 1100; env.win.emit("scroll"); env.win.scrollY = 400; env.win.emit("scroll");
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    assert.equal(evOf(env, "trial_end").pop()!.payload.page_scroll_max, Math.round(100 * 1100 / (3000 - 800)));
  });

  test("scroll: the trial page scrolls inside a container; its scroll events (not bubbling) count too", async () => {
    const s = await toTrial1(h, "?list=1");
    const { env } = h;
    env.doc.emit("scroll", { target: { scrollHeight: 1000, clientHeight: 400, scrollTop: 300 } });
    env.doc.emit("scroll", { target: { scrollHeight: 1000, clientHeight: 400, scrollTop: 150 } });
    env.doc.emit("scroll", { target: env.doc });   // window scroll arrives here too and is handled by the window listener
    s.rate("familiarity", 3); s.unlockSources(); s.choose("accept"); s.confirm();
    assert.equal(evOf(env, "trial_end").pop()!.payload.page_scroll_max, 50);
  });
});
