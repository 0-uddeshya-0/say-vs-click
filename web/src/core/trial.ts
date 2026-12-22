/* State of the running trial, panel time accounting, recovery after a reload, and the trial row. */
import type { Item, PracticeItem } from "./items.ts";
import type { Choice, EventRec, Likert, Step, TrialPlan, TrialRow } from "./types.ts";

export interface PanelState {
  open: boolean; expansions: number; msA: number; msB: number;
  /** active ms of the current expansion, reported with panel_collapse */
  curA: number; curB: number;
  before: boolean; after: boolean;
  last: number; wasActive: boolean;
}

export interface Cur {
  t: TrialPlan; it: Item | PracticeItem; practice: boolean; step: Step;
  startedAt: number; unlockedAt: number | null; ratingMs: number | null;
  familiarity: Likert | null;
  choice: Choice | null; changes: number; firstChoiceAt: number | null;
  links: number[]; menus: number; awayMs: number; awayN: number; linkAwayMs: number; chipClicks: number; pageScroll: number;
  restarts: number; panel: PanelState;
}

export function newCur(t: TrialPlan, it: Item | PracticeItem, practice: boolean, now: number, restarts: number, familiarity: Likert | null): Cur {
  return { t, it, practice, step: "A", startedAt: now, unlockedAt: null, ratingMs: null, familiarity, choice: null, changes: 0, firstChoiceAt: null,
    links: [], menus: 0, awayMs: 0, awayN: 0, linkAwayMs: 0, chipClicks: 0, pageScroll: 0, restarts,
    panel: { open: false, expansions: 0, msA: 0, msB: 0, curA: 0, curB: 0, before: false, after: false, last: now, wasActive: false } };
}

/** The rating required in step A is set (pre_task: familiarity comes from the topic screen, so step A has nothing to rate). */
export const ratingsComplete = (c: Cur, mode: "per_trial" | "pre_task"): boolean => mode === "pre_task" || c.familiarity !== null;

/** Adds the time since the last tick to the open panel, if the page was visible and focused during that time. */
export function panelTick(c: Cur, now: number, activeNow: boolean): void {
  const p = c.panel;
  if (p.open && p.wasActive) {
    const d = now - p.last;
    if (c.step === "A") { p.msA += d; p.curA += d; } else { p.msB += d; p.curB += d; }
  }
  p.last = now; p.wasActive = activeNow;
}

type P = Record<string, unknown>;
/** After a reload (or a tab that the phone discarded) what was done in this question before the reload still counts. */
export function recover(c: Cur, events: EventRec[]): void {
  events.forEach((ev) => {
    if (ev.trial !== c.t.index || ev.item !== c.t.item || !ev.payload) return;
    const p = ev.payload as P;
    if (ev.type === "source_link_click") c.links.push(Number(p.source));
    else if (ev.type === "source_link_contextmenu") c.menus++;
    else if (ev.type === "chip_locked_click") c.chipClicks++;
    else if (ev.type === "away_end") { const ms = Number(p.ms) || 0; c.awayMs += ms; c.awayN++; if (p.after_link) c.linkAwayMs += ms; }
    else if (ev.type === "panel_expand") { c.panel.expansions++; if (p.rated) c.panel.after = true; else c.panel.before = true; }
    else if (ev.type === "panel_collapse") { c.panel.msA += Number(p.ms_a) || 0; c.panel.msB += Number(p.ms_b) || 0; if (p.rated) c.panel.after = true; }
  });
}

export function buildRow(sessionId: string, list: number, c: Cur, end: number, correct: boolean): TrialRow {
  const t = c.t, distinct = Array.from(new Set(c.links)), p = c.panel;
  const row: TrialRow = {
    session_id: sessionId, list, block: t.block, trial_index: t.index, item: t.item, group: t.group, trace: t.trace ? 1 : 0, supported: t.supported ? 1 : 0, key: t.key,
    decision: c.choice as Choice, correct: correct ? 1 : 0, opened_any: c.links.length ? 1 : 0,
    verification_success: (!t.supported && c.choice === "reject" && c.links.length > 0) ? 1 : 0,
    familiarity: c.familiarity ?? "", rating_ms: c.ratingMs ?? 0, step_b_ms: end - (c.unlockedAt ?? end),
    first_choice_ms: (c.firstChoiceAt ?? end) - c.startedAt, trial_ms: end - c.startedAt, decision_changes: c.changes, n_chip_locked_clicks: c.chipClicks,
    panel_expansions: p.expansions, panel_expanded_ms: Math.round(p.msA + p.msB), panel_expanded_a_ms: Math.round(p.msA), panel_expanded_b_ms: Math.round(p.msB),
    panel_before_rating: p.before ? 1 : 0, panel_after_rating: p.after ? 1 : 0,
    n_link_clicks: c.links.length, n_link_menu: c.menus, n_links_distinct: distinct.length, link_order: c.links.join(">"),
    link_away_ms: c.linkAwayMs, away_ms: c.awayMs, n_away: c.awayN, restarts: c.restarts,
  };
  return row;   // key order = TRIAL_COLS (checked in tests)
}
