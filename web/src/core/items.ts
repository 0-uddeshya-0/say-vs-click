/* The item bank is bundled with the app. `text` of a source is for the audit of the bank only and never reaches the snapshot. */
import data from "../data/items.json" with { type: "json" };
import type { Key } from "./types.ts";

export interface Source { title: string; domain: string; url: string; oldid: number | null; text: string }
export interface Item {
  id: string; group: number; key: Key; topic: string; question: string;
  answer: { s: string; u: string }; trace: { s: string; u: string }; sources: Source[];
}
export interface PracticeItem extends Omit<Item, "answer" | "trace"> { answer: { s: string }; trace: { s: string } }

export const ITEMS = data.items as unknown as Item[];
export const PRACTICE = data.practice as unknown as PracticeItem;
export const ITEMS_VERSION: string = data.version;
export const BY_ID: Record<string, Item> = {};
ITEMS.forEach((i) => { BY_ID[i.id] = i; });

/** The question text shown to participants for either variant: a practice item has only the supported variant. */
export const answerOf = (it: Item | PracticeItem, supported: boolean): string => (supported ? it.answer.s : (it as Item).answer.u);
export const traceOf = (it: Item | PracticeItem, supported: boolean): string => (supported ? it.trace.s : (it as Item).trace.u);
