/* Questionnaire definition, validation and the final record. The UI owns labels and option texts, the core owns names, values and rules. */
import { mulberry32, shuffle } from "./design.ts";
import type { AnswerValue } from "./types.ts";

export const OPEN_MAX = 600;
export const OPEN_FIELDS = ["study_about", "open_why", "skip_why", "trace_use", "comment"];
export const ATTENTION_CORRECT = 4;
/** The attention item in the questionnaire has its own target, so that it is not a repeat of the check after trial 4. */
export const ATTENTION_Q_CORRECT = 2;
export const ATTENTION_PROMPT = "To show that you are reading, please select 'Somewhat agree'";
export const ATTENTION_OPTIONS = [
  { v: 1, label: "Strongly disagree" }, { v: 2, label: "Somewhat disagree" }, { v: 3, label: "Neither agree nor disagree" },
  { v: 4, label: "Somewhat agree" }, { v: 5, label: "Strongly agree" }];

/** Stored option values of the closed single-choice fields (attention_q is a number 1..5). */
export const OPTIONS: Record<string, readonly string[]> = {
  habit_check: ["never", "rarely", "sometimes", "often", "always"],
  ai_use: ["never", "lt_monthly", "monthly", "weekly", "daily"],
  age: ["18-24", "25-34", "35-44", "45-54", "55-64", "65+", "na"],
  education: ["secondary", "vocational", "bachelor", "master", "doctorate", "other", "na"],
  english: ["basic", "intermediate", "advanced", "native"],
};

export const isOpen = (name: string): boolean => OPEN_FIELDS.indexOf(name) >= 0;

/** Order of the two "why" questions (why opened, why not opened); drawn once per session and stored as q_open_order. */
export const WHY_FIELDS = ["open_why", "skip_why"];
export function drawOpenOrder(seed: number): string[] {
  return shuffle(WHY_FIELDS.slice(), mulberry32((seed + 0x9e3779b9) | 0));
}

/** study_about is asked first and alone, so that the questions about sources and the panel cannot prime the answer. */
export function pagesFor(order: string[]): string[][] {
  return [
    ["study_about"],
    order.concat(["trace_use"]),
    ["habit_check", "ai_use", "attention_q"],
    ["age", "education", "english", "comment"],
  ];
}

export const allFields = (order: string[]): string[] => pagesFor(order).reduce((a, p) => a.concat(p), [] as string[]);

/** Returns the value as it is stored, or undefined when the field is unknown or the value is not allowed. */
export function normalize(name: string, v: AnswerValue): string | number | undefined {
  if (isOpen(name)) return typeof v === "string" ? v.slice(0, OPEN_MAX) : undefined;
  if (name === "attention_q") { const n = typeof v === "number" ? v : (typeof v === "string" && v.trim() !== "" ? Number(v) : NaN); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined; }
  const opts = OPTIONS[name];
  return opts && typeof v === "string" && opts.indexOf(v) >= 0 ? v : undefined;
}

export const isRequired = (name: string): boolean => name !== "comment";

/** Required fields of a page without a usable answer (an open answer of white space only does not count). */
export function missingOn(names: string[], answers: Record<string, AnswerValue>): string[] {
  return names.filter((n) => {
    if (!isRequired(n)) return false;
    const v = answers[n];
    return isOpen(n) ? typeof v !== "string" || v.trim() === "" : v === undefined;
  });
}

/** The questionnaire object of the final record: every column present, "" where a field was left empty. */
export function buildQ(answers: Record<string, AnswerValue>, columns: string[]): Record<string, string | number> {
  const o: Record<string, string | number> = {};
  columns.forEach((k) => {
    const v = answers[k];
    if (v === undefined) o[k] = "";
    else if (Array.isArray(v)) o[k] = v.join("|");
    else o[k] = typeof v === "string" ? v.trim() : v;
  });
  return o;
}

/** Trust scale after each block: the eight items of the XAI trust scale (Hoffman et al., 2023, Table 8), answered 1 (disagree strongly) to 5 (agree strongly).
 * The wording of the items is in the UI (copy.ts). Item 6 is worded negatively ("wary"); the answers are stored as given, and scoring is left to the analysis. */
export const TRUST_ITEMS = 8;
