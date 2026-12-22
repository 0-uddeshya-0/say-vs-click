/* Shared types of the core. The UI imports Snapshot, Likert and Phase from here. */
export type Likert = 1 | 2 | 3 | 4 | 5;
export type Key = "yes" | "no";
export type Choice = "accept" | "reject";
export type Step = "A" | "B";

export type Phase =
  | "gate" | "consent" | "loading" | "closed" | "instructions" | "practice_intro" | "practice" | "practice_done"
  | "topics" | "block_intro" | "trial" | "block_scale" | "attention" | "questionnaire" | "debrief" | "resume" | "done" | "failed";

export type AnswerValue = string | number | string[];

export interface Snapshot {
  phase: Phase;
  /** Whether the Reasoning panel is shown in the block on screen (block_intro, trial and block_scale). Always false for the practice question. */
  trace: boolean;
  /** Block on screen (1 or 2), 0 outside the blocks. */
  block: number;
  /** The block in which the Reasoning panel is shown (1 or 2); 0 until a list is assigned. */
  traceBlock: number;
  sessionCode: string;
  trialNumber: number;
  trialTotal: number;
  trial: null | {
    practice: boolean;
    step: Step;
    question: string;
    answer: string;
    traceText: string | null;
    topic: string;
    sources: { n: number; title: string; domain: string; url: string }[];
    familiarity: Likert | null;
    choice: Choice | null;
    canUnlock: boolean;
    canConfirm: boolean;
    /** Additive to the contract: whether the Reasoning panel is expanded, so the UI can render it controlled. */
    panelOpen: boolean;
  };
  comprehension: { attempt: number; failed: boolean };
  topics: { id: string; topic: string; value: Likert | null }[];
  /** Trust scale after a block: one answer per item, null while open. */
  scale: { block: number; answers: (Likert | null)[]; complete: boolean };
  attention: { prompt: string; options: { v: number; label: string }[]; value: number | null };
  questionnaire: { page: number; pages: number; fields: string[]; answers: Record<string, AnswerValue>; missing: string[] };
  result: { score: number; total: number; rows: { index: number; question: string; key: Key; aiCorrect: boolean; youCorrect: boolean }[] };
  submit: "saving" | "saved" | "failed" | "preview";
  resume: { done: number; total: number };
}

/** One row per non-practice trial. Key order = column order of the sheets "trials" and "trials_partial" (see columns.ts). */
export interface TrialRow {
  session_id: string;
  list: number;
  block: 1 | 2;
  trial_index: number;
  item: string;
  group: number;
  trace: 0 | 1;
  supported: 0 | 1;
  key: Key;
  decision: Choice;
  correct: 0 | 1;
  opened_any: 0 | 1;
  verification_success: 0 | 1;
  familiarity: number | "";
  rating_ms: number;
  step_b_ms: number;
  first_choice_ms: number;
  trial_ms: number;
  decision_changes: number;
  n_chip_locked_clicks: number;
  panel_expansions: number;
  panel_expanded_ms: number;
  panel_expanded_a_ms: number;
  panel_expanded_b_ms: number;
  panel_before_rating: 0 | 1;
  panel_after_rating: 0 | 1;
  n_link_clicks: number;
  n_link_menu: number;
  n_links_distinct: number;
  link_order: string;
  link_away_ms: number;
  away_ms: number;
  n_away: number;
  restarts: number;
}

/** One row per block: the trust scale answered after the four trials of the block (answers 1..5, 5 = agree strongly). */
export interface BlockRow {
  session_id: string;
  list: number;
  block: 1 | 2;
  trace: 0 | 1;
  trust_1: number; trust_2: number; trust_3: number; trust_4: number; trust_5: number; trust_6: number; trust_7: number; trust_8: number;
  scale_ms: number;
}

export interface EventRec {
  seq: number;
  t: number;
  wall: string;
  trial: number | null;
  item: string | null;
  type: string;
  visible: boolean;
  payload: unknown;
}

export interface Session {
  session_id: string;
  list: number | null;
  items_version: string;
  /** CONFIG.STUDY_VERSION when the session was created; a session of another major version is not resumed. */
  sv?: string;
  seed: number;
  src: "prolific" | "public" | "";
  started_at: string;
  done: boolean;
  saved: boolean;
  /** start info fetched (or made locally): a reload before the first trial does not draw a second list from the endpoint */
  started: boolean;
  starts: Record<string, number>;
  /** random order of the three open-ended questions, drawn once per session */
  qorder: string[];
}

export interface Attention { value: number; ok: boolean }

export interface Progress {
  events: EventRec[];
  trialRows: TrialRow[];
  blocks: BlockRow[];
  A: Record<string, AnswerValue>;
  attention: Attention | null;
  topics: Record<string, Likert>;
}

export interface TrialPlan { index: number; block: 1 | 2; item: string; group: number; key: Key; trace: boolean; supported: boolean }
