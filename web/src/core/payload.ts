/* The record that is sent: pure functions, no DOM. */
import type { BlockRow, EventRec, TrialRow } from "./types.ts";

// the server refuses a record above 300,000 characters; the finished questions and the answers are never dropped, event types of lower priority go first
export const MAX_BODY = 270000;
const set = (s: string): Record<string, 1> => s.split(" ").reduce((o, k) => { o[k] = 1; return o; }, {} as Record<string, 1>);
export const LOW_EVENTS = set("text_select copy contextmenu viewport zoom connectivity visibility window_blur window_focus chip_locked_click");
export const CORE_EVENTS = set("session_start device start_info consent_given screen comprehension trial_start trial_restart trial_end rating_submit panel_expand panel_collapse " +
  "source_link_click source_link_contextmenu source_link_return decision_select decision_confirm away_start away_end attention_check topic_rating q_answer questionnaire_submit " +
  "rating_change session_end resume pagehide pageshow device_gate about_toggle scale_answer scale_submit");

export interface Parts {
  meta: Record<string, unknown>;
  trials: TrialRow[];
  blocks: BlockRow[];
  questionnaire: Record<string, string | number> | null;
  events: EventRec[];
}

/** compact = no events (a beacon is limited to about 64 KB, and the server stores events only with a complete record). */
export function buildBody(p: Parts, final: boolean, compact?: boolean): string {
  const build = (ev: EventRec[], dropped: number) => JSON.stringify({
    meta: Object.assign({}, p.meta, { final: !!final, n_trials_done: p.trials.length, events_dropped: dropped || 0 }),
    trials: p.trials, blocks: p.blocks, questionnaire: p.questionnaire, events: ev });
  if (compact) return build([], 0);
  const all = p.events;
  let out = build(all, 0);
  if (out.length > MAX_BODY) {
    let ev = all.filter((e) => !LOW_EVENTS[e.type]); out = build(ev, all.length - ev.length);
    if (out.length > MAX_BODY) {
      ev = all.filter((e) => CORE_EVENTS[e.type]); out = build(ev, all.length - ev.length);
      if (out.length > MAX_BODY) out = build([], all.length);
    }
  }
  return out;
}

const sum = (rows: TrialRow[], k: keyof TrialRow): number => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);

/** Per-participant totals, stored with the session so that one row describes what a person did. */
export function summarize(rows: TrialRow[]) {
  const cnt = (f: (r: TrialRow) => boolean) => rows.filter(f).length;
  return {
    n_correct: cnt((r) => r.correct === 1), n_accept: cnt((r) => r.decision === "accept"),
    n_trials_source_opened: cnt((r) => r.opened_any === 1), n_trials_link_clicked: cnt((r) => r.n_link_clicks > 0),
    n_link_clicks: sum(rows, "n_link_clicks"), n_link_menu: sum(rows, "n_link_menu"), n_chip_locked_clicks: sum(rows, "n_chip_locked_clicks"),
    n_panel_expansions: sum(rows, "panel_expansions"), panel_expanded_ms: sum(rows, "panel_expanded_ms"), n_restarts: sum(rows, "restarts"),
    link_away_ms: sum(rows, "link_away_ms"), away_ms: sum(rows, "away_ms"),
    n_unsupported_rejected: cnt((r) => r.supported === 0 && r.decision === "reject"), n_verification_success: sum(rows, "verification_success"),
    trials_ms: sum(rows, "trial_ms"),
  };
}
