import test, { describe } from "node:test";
import assert from "node:assert/strict";
import { LISTS, buildTrials, decodeList, mulberry32, validBlockPatterns } from "../src/core/design.ts";
import { BY_ID, ITEMS, ITEMS_VERSION, PRACTICE } from "../src/core/items.ts";
describe("design", () => {
  test("bank: 16 items, 4 groups of 2 yes + 2 no, one topic per item, answers begin with the key variant", () => {
    assert.equal(ITEMS.length, 16);
    assert.equal(new Set(ITEMS.map((i) => i.id)).size, 16);
    assert.equal(new Set(ITEMS.map((i) => i.topic)).size, 16);
    for (let g = 0; g < 4; g++) {
      const grp = ITEMS.filter((i) => i.group === g);
      assert.equal(grp.length, 4, "group " + g);
      assert.equal(grp.filter((i) => i.key === "yes").length, 2, "yes in group " + g);
    }
    for (const it of ITEMS) {
      const says = (a: string) => (/^\s*yes\b/i.test(a) ? "yes" : /^\s*no\b/i.test(a) ? "no" : null);
      assert.equal(says(it.answer.s), it.key, it.id + " supported");
      assert.equal(says(it.answer.u), it.key === "yes" ? "no" : "yes", it.id + " unsupported");
      assert.equal(typeof it.trace.s, "string"); assert.equal(typeof it.trace.u, "string");
      assert.equal(it.sources.length, 3);
      for (const s of it.sources) assert.match(s.url, /^https:\/\/en\.wikipedia\.org\//);
    }
    assert.equal(PRACTICE.id, "practice"); assert.equal(typeof PRACTICE.trace.s, "string"); assert.equal(PRACTICE.sources.length, 3);
    assert.equal(ITEMS_VERSION, "v3-2026-12-17");
    assert.equal(BY_ID.apollo.group, 0);
  });

  test("decodeList: four bits", () => {
    assert.deepEqual(decodeList(0), { list: 0, traceFirst: false, set: 0, unsupportedGroup: 0, supportedGroup: 1, swap: 0 });
    assert.deepEqual(decodeList(1), { list: 1, traceFirst: true, set: 0, unsupportedGroup: 0, supportedGroup: 1, swap: 0 });
    assert.equal(decodeList(2).set, 1); assert.equal(decodeList(2).unsupportedGroup, 2);
    assert.equal(decodeList(4).unsupportedGroup, 1); assert.equal(decodeList(7).unsupportedGroup, 3); assert.equal(decodeList(7).traceFirst, true);
    assert.equal(decodeList(8).swap, 1); assert.equal(decodeList(15).swap, 1); assert.equal(decodeList(7).swap, 0);
    assert.equal(decodeList(27).list, 11);
    assert.equal(decodeList(-1).list, 15);
  });

  test("valid block patterns: first supported, two of each kind", () => {
    const ps = validBlockPatterns();
    assert.equal(ps.length, 3);
    for (const p of ps) { assert.equal(p.length, 4); assert.equal(p[0], true); assert.equal(p.filter(Boolean).length, 2); }
    assert.equal(new Set(ps.map((p) => p.join())).size, 3);
  });

  test("buildTrials: 16 lists x 200 seeds satisfy the whole design", () => {
    for (let list = 0; list < LISTS; list++) {
      const d = decodeList(list);
      for (let seed = 1; seed <= 200; seed++) {
        const t = buildTrials(ITEMS, list, seed);
        assert.equal(t.length, 8);
        assert.deepEqual(t.map((x) => x.index), [1, 2, 3, 4, 5, 6, 7, 8]);
        assert.deepEqual(t.map((x) => x.block), [1, 1, 1, 1, 2, 2, 2, 2]);
        assert.equal(new Set(t.map((x) => x.item)).size, 8, "no repeated item");
        assert.equal(t.filter((x) => x.supported).length, 4);
        // exactly one set: the supported group and the unsupported group
        assert.deepEqual([...new Set(t.map((x) => x.group))].sort(), [d.supportedGroup, d.unsupportedGroup].sort());
        for (const x of t) assert.equal(x.group === d.unsupportedGroup, !x.supported, "a group is all supported or all unsupported");
        // blocks: two supported and two unsupported, first supported, two yes and two no, trace in one block only
        const blocks = [t.slice(0, 4), t.slice(4)];
        blocks.forEach((b, i) => {
          assert.equal(b.filter((x) => x.supported).length, 2); assert.equal(b[0].supported, true);
          assert.equal(b.filter((x) => x.key === "yes").length, 2); assert.equal(b.filter((x) => x.key === "no").length, 2);
          for (const sup of [true, false]) { const g = b.filter((x) => x.supported === sup); assert.equal(g.filter((x) => x.key === "yes").length, 1, "one yes-key item per kind and block"); }
          assert.ok(b.every((x) => x.trace === b[0].trace), "trace is a block property");
          assert.equal(b[0].trace, d.traceFirst ? i === 0 : i === 1);
        });
        assert.notEqual(blocks[0][0].trace, blocks[1][0].trace);
        // the two blocks split every group in halves
        for (const g of [d.supportedGroup, d.unsupportedGroup]) assert.equal(t.filter((x) => x.group === g).length, 4);
        assert.deepEqual(buildTrials(ITEMS, list, seed), t);   // determinism
      }
    }
  });

  test("buildTrials: over the 16 lists every item is in each trace x supported cell twice, and the lists are balanced", () => {
    const cells: Record<string, number> = {}, first = { true: 0, false: 0 }, swaps = [0, 0];
    const unsupported = [0, 0, 0, 0];
    for (let list = 0; list < LISTS; list++) {
      const d = decodeList(list);
      buildTrials(ITEMS, list, 1).forEach((x) => { const k = x.item + "|" + x.trace + "|" + x.supported; cells[k] = (cells[k] || 0) + 1; });
      first[String(d.traceFirst) as "true" | "false"]++; swaps[d.swap]++; unsupported[d.unsupportedGroup]++;
    }
    for (const it of ITEMS) for (const tr of [true, false]) for (const sup of [true, false]) assert.equal(cells[it.id + "|" + tr + "|" + sup], 2, it.id + " " + tr + " " + sup);
    assert.deepEqual(first, { true: 8, false: 8 }); assert.deepEqual(swaps, [8, 8]); assert.deepEqual(unsupported, [4, 4, 4, 4]);
  });

  test("buildTrials: orders differ between seeds, and the first item varies", () => {
    const firsts = new Set<string>(), orders = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) { const t = buildTrials(ITEMS, 2, seed); firsts.add(t[0].item); orders.add(t.map((x) => x.item).join()); }
    assert.ok(firsts.size >= 2); assert.ok(orders.size > 60);
  });

  test("mulberry32: deterministic and in [0, 1)", () => {
    const a = mulberry32(5), b = mulberry32(5);
    for (let i = 0; i < 100; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
  });
});
