/* Design logic without any DOM access.
 * list 0..15 = four bits: bit0 trace block first, bit1 set (0: groups 0+1, 1: groups 2+3), bit2 which group of the set is unsupported,
 * bit3 which half of every group goes with the trace block.
 * Eight trials in two blocks of four. Both blocks use the same assistant, and the Reasoning panel is shown in one of them only.
 * Each block holds two supported answers (from the supported group) and two unsupported answers (from the other group of the set).
 * The half of a group is one yes-key and one no-key item, so that both blocks hold two yes and two no. */
import type { Item } from "./items.ts";
import type { TrialPlan } from "./types.ts";

export const LISTS = 16;
export const BLOCK_SIZE = 4;
export const BLOCKS = 2;

export function mulberry32(a: number): () => number {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export interface Design { list: number; traceFirst: boolean; set: 0 | 1; unsupportedGroup: number; supportedGroup: number; swap: 0 | 1 }

export function decodeList(list: number): Design {
  const l = ((Math.trunc(list) % LISTS) + LISTS) % LISTS;
  const set = ((l >> 1) & 1) as 0 | 1;
  return { list: l, traceFirst: (l & 1) === 1, set, unsupportedGroup: set * 2 + ((l >> 2) & 1), supportedGroup: set * 2 + (1 - ((l >> 2) & 1)), swap: ((l >> 3) & 1) as 0 | 1 };
}

let PATTERNS: boolean[][] | null = null;
/** All orders of "supported" over the four trials of a block: first supported, two of each kind (three orders; a run of three is impossible). */
export function validBlockPatterns(): boolean[][] {
  if (PATTERNS) return PATTERNS;
  const out: boolean[][] = [];
  for (let m = 0; m < 8; m++) {
    const p = [true, ((m >> 0) & 1) === 1, ((m >> 1) & 1) === 1, ((m >> 2) & 1) === 1];
    if (p.filter(Boolean).length === 2) out.push(p);
  }
  return (PATTERNS = out);
}

/** The two items of a group that belong to the same block: one yes-key and one no-key item. */
function half(group: Item[], h: 0 | 1): Item[] {
  const yes = group.filter((it) => it.key === "yes"), no = group.filter((it) => it.key === "no");
  if (yes.length !== 2 || no.length !== 2) throw new Error("item bank: a group needs two yes-key and two no-key items");
  return [yes[h], no[h]];
}

/** Drawing the pattern and then the items per kind gives every valid order the same probability, without a retry loop. */
export function buildTrials(items: Item[], list: number, seed: number): TrialPlan[] {
  const d = decodeList(list), rnd = mulberry32(seed);
  const sup = items.filter((it) => it.group === d.supportedGroup), uns = items.filter((it) => it.group === d.unsupportedGroup);
  if (sup.length !== 4 || uns.length !== 4) throw new Error("item bank: groups " + d.supportedGroup + " and " + d.unsupportedGroup + " need four items each");
  const pats = validBlockPatterns(), out: TrialPlan[] = [];
  const order = d.traceFirst ? [true, false] : [false, true];   // trace of block 1 and block 2
  order.forEach((trace, b) => {
    const h = (trace ? d.swap : 1 - d.swap) as 0 | 1;
    const s = shuffle(half(sup, h), rnd), u = shuffle(half(uns, h), rnd), pattern = pats[Math.floor(rnd() * pats.length)];
    let si = 0, ui = 0;
    pattern.forEach((supported) => {
      const it = supported ? s[si++] : u[ui++];
      out.push({ index: out.length + 1, block: (b + 1) as 1 | 2, item: it.id, group: it.group, key: it.key, trace, supported });
    });
  });
  return out;
}
