/* Column lists of the endpoint (apps-script.gs, api 9). The order here is the order in the sheets; tests compare both files. */
import type { BlockRow, TrialRow } from "./types.ts";

export const TRIAL_COLS: (keyof TrialRow)[] = [
  "session_id", "list", "block", "trial_index", "item", "group", "trace", "supported", "key", "decision", "correct", "opened_any", "verification_success",
  "familiarity", "rating_ms", "step_b_ms", "first_choice_ms", "trial_ms", "decision_changes", "n_chip_locked_clicks",
  "panel_expansions", "panel_expanded_ms", "panel_expanded_a_ms", "panel_expanded_b_ms", "panel_before_rating", "panel_after_rating",
  "n_link_clicks", "n_link_menu", "n_links_distinct", "link_order", "link_away_ms", "away_ms", "n_away", "restarts"];

/** One row per block and participant (sheet "blocks"). */
export const BLOCK_COLS: (keyof BlockRow)[] = [
  "session_id", "list", "block", "trace", "trust_1", "trust_2", "trust_3", "trust_4", "trust_5", "trust_6", "trust_7", "trust_8", "scale_ms"];

/** Totals per participant, computed in the browser from the trial rows. */
export const SUM_COLS = [
  "n_correct", "n_accept", "n_trials_source_opened", "n_trials_link_clicked", "n_link_clicks", "n_link_menu", "n_chip_locked_clicks",
  "n_panel_expansions", "panel_expanded_ms", "n_restarts", "link_away_ms", "away_ms", "n_unsupported_rejected", "n_verification_success",
  "attention_check", "attention_check_ok", "attention_q_ok", "trials_ms", "duration_ms", "n_events"];

/** Meta fields stored as columns of "sessions" between final and the totals. */
export const META_COLS = [
  "study_version", "items_version", "list", "trace_first", "set", "unsupported_group", "item_swap", "topic_knowledge_mode", "device_gate", "q_open_order",
  "src", "started_at", "n_trials_done"];

export const Q_COLS = [
  "study_about", "open_why", "skip_why", "trace_use", "comment", "habit_check", "ai_use", "attention_q", "age", "education", "english"];

export const SESSION_COLS = ["received_at", "session_id", "final"].concat(META_COLS, SUM_COLS, ["window", "user_agent"], Q_COLS, ["raw_json"]);
