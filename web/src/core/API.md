# Core API (contract between `src/core/*` and the React UI)

Language: TypeScript, no React inside `core/`. Relative imports with `.ts` extension (so `node --test` can run the tests with built-in type stripping, Node 22). DOM access only for logging listeners and `localStorage`/`fetch`/`sendBeacon`.

Exports the UI imports: `study` from `src/core/study.ts` (singleton, `createStudy(opts)` makes more for tests), types `Snapshot`, `Likert`, `Phase` from `src/core/types.ts`, `CONFIG` from `src/core/config.ts`.

## Study (v4) in one paragraph
Within-participants trace factor. Each participant answers EIGHT trials drawn from the 16-item bank (4 groups x 4 items, each group 2 `yes` + 2 `no` keys), in two blocks of four. The same assistant is used in both blocks; the Reasoning panel is shown in one block only. `list` 0..15 is handed out by the endpoint in rotation (`?action=start`, existing contract) and decodes to four bits (`decodeList` in `design.ts`):
`traceFirst = (list & 1) === 1` (the block with the panel comes first); bit 1 = `set` (0: groups 0+1, 1: groups 2+3), bit 2 = which group of the set is shown with the UNSUPPORTED answer variant (`unsupportedGroup = set*2 + bit2`, the other group of the set is supported), bit 3 = `swap` (which half of each group goes with the panel block). A "half" of a group is one `yes` item and one `no` item, so each block holds 2 supported + 2 unsupported answers and 2 `yes` + 2 `no` keys. Order inside a block: seeded (mulberry32 from the session `seed`), first trial supported, one of three valid supported/unsupported patterns (TTFF, TFTF, TFFT) drawn at random. The practice trial (item id `practice`, supported variant) never shows the panel.
Preview mode (empty `ENDPOINT_URL`): `list` from `?list=n` (modulo 16) or random, nothing is sent, JSON download offered. `?src=` is stored as `prolific`, `public` or empty. `?reset` starts a new session. Storage keys are `svc3_session`, `svc3_progress_<id>`, `svc3_final_<id>`; `svc2_*` is never read.

## Flow
`consent -> instructions (+ 2 comprehension items) -> practice -> practice_done -> block_intro (1) -> trials 1..4 -> block_scale (1) -> attention check -> block_intro (2) -> trials 5..8 -> block_scale (2) -> questionnaire -> debrief`.
`block_intro` says whether the Reasoning panel is shown in this part. `block_scale` is the eight-item trust scale of Hoffman et al. (2023, Frontiers in Computer Science, Table 8) with "[tool]" replaced by "the assistant", answered 1..5 (5 = agree strongly) and stored raw: item 6 ("I am wary of the assistant.") is the only negatively worded item, and reversing it is left to the analysis (the article does not state a scoring rule). The assistant is the trust object in both blocks, so the scale compares the same object with and without the panel.

## Trial = two steps on ONE screen
Step A: question, answer, three LOCKED source chips, (panel block: collapsed Reasoning panel above the answer text), one required 5-point rating (`familiarity` with the topic, no default). Continue enabled when it is set. Continue = `unlockSources()`. There is no per-answer trust rating.
Step B: same screen, rating frozen, sources unlocked as real links (Wikipedia permalinks, `target=_blank rel=noopener`), Accept / Reject (changeable) + Confirm. After confirm: next trial, or the block scale after trial 4 and trial 8.
Config flag `TOPIC_KNOWLEDGE: "per_trial" | "pre_task"`. `per_trial` (default): familiarity rated in step A. `pre_task`: one screen before trial 1 rates the 8 assigned topics (one item per `topic` label, listed in trial order), step A has nothing to rate and `ratingsComplete` is true (`rate('familiarity')` is ignored; `snapshot.trial.familiarity` carries the topic rating). Both work; the logged column `familiarity` is filled either way. The practice trial has no topic rating in `pre_task`.

Definitions used in the trial row:
- `rating_ms` = trial start to `unlockSources()`; `step_b_ms` = unlock to `confirm()`; `trial_ms` = start to confirm; `first_choice_ms` = start to the first Accept/Reject.
- "rated" = the required rating of step A is set (in `pre_task`: nothing to rate), or the step is B.
- `panel_before_rating` = the panel was expanded at some time while not rated; `panel_after_rating` = the panel was expanded at some time while rated (a panel that is open when the last rating is set or when step B starts counts). `panel_expansions` = number of expand actions. `panel_expanded_ms` (`_a_ms`, `_b_ms`) = time the panel was open, counted only while the page is visible AND focused; an expansion that spans the unlock is split at the unlock.
- `opened_any` = at least one source LINK click in step B; `verification_success` = unsupported answer rejected AND opened_any.
- `correct`: `judgedCorrect = (choice === 'accept') === (answerSays === it.key)` with `answerSays = supported ? key : opposite`; debrief rows use `aiCorrect = supported`, `youCorrect = correct`.

## Phases (`snapshot.phase`)
`gate | consent | loading | closed | instructions | practice_intro? | practice | practice_done | topics | block_intro | trial | block_scale | attention | questionnaire | debrief | resume | done | failed`
- `topics` only with `pre_task`. `gate` = computer-only gate: `(pointer: coarse)` AND `innerWidth < 768`, only when `CONFIG.DEVICE_GATE` (logs `device_gate`). `done` = this browser already finished (also after a failed comprehension check). `failed` = both comprehension attempts wrong.
- `practice_intro` is never emitted: a correct comprehension answer goes straight to `practice`. `startPractice()` only acts in `practice_intro`.
- `resume`: a reload after at least one finished trial. `continueSession()` continues at the next unanswered trial. After 4 finished trials it goes to the block 1 scale (while that is unanswered), then the attention check (while unanswered), then the block 2 intro; after 8 finished trials to the block 2 scale, then the questionnaire. A reload before the first finished trial starts again at `consent` (the list is kept, no second list is drawn). A reload after trial 4 and before the first trial of block 2 is finished goes through the same steps, so the block 2 intro appears again (after the block 1 scale and the attention check, which are not asked twice).

## Snapshot (what the UI renders)
```ts
interface Snapshot {
  phase: Phase;
  trace: boolean;                 // the Reasoning panel is part of the block on screen (false for the practice trial and before the design is known)
  block: 0 | 1 | 2;               // 0 before block 1 and in the practice trial
  traceBlock: 1 | 2 | 0;          // the block that shows the panel (0 until known)
  scale: { block: 1 | 2; answers: (Likert | null)[]; complete: boolean };   // block_scale phase: the 8 items, in order
  sessionCode: string;            // first 8 chars of session_id
  trialNumber: number; trialTotal: number;   // 1..8, 8 (practice: 0)
  trial: null | {
    practice: boolean; step: 'A' | 'B';
    question: string; answer: string; traceText: string | null;   // traceText null when !trace
    topic: string;                                                // topic label of the item
    sources: { n: number; title: string; domain: string; url: string }[]; // n = 1..3, source text is never exposed
    familiarity: Likert | null; choice: 'accept' | 'reject' | null;
    canUnlock: boolean; canConfirm: boolean;
    panelOpen: boolean;           // ADDED: Reasoning panel expanded (false at the start of every trial); drive the Collapsible with it
  };
  comprehension: { attempt: number; failed: boolean };           // attempt 0|1, failed = the last attempt was wrong (show the error)
  topics: { id: string; topic: string; value: Likert | null }[]; // pre_task screen, [] otherwise
  attention: { prompt: string; options: { v: number; label: string }[]; value: number | null };
  questionnaire: { page: number; pages: number; fields: string[]; answers: Record<string, string | number | string[]>; missing: string[] };
  //   page is 1-based (1..pages, pages = 3); fields = names of the CURRENT page in display order (ADDED); missing = names flagged after a failed nextPage
  result: { score: number; total: number; rows: { index:number; question:string; key:'yes'|'no'; aiCorrect:boolean; youCorrect:boolean }[] };
  submit: 'saving' | 'saved' | 'failed' | 'preview';
  resume: { done: number; total: number };
}
```
`Likert = 1|2|3|4|5`. `getSnapshot()` returns the same object until state changes.

## Actions (all synchronous unless Promise)
```ts
study.init(): Promise<void>                   // restore session, log device/session_start, pick first phase; idempotent (StrictMode safe)
study.subscribe(fn: () => void): () => void   // useSyncExternalStore
study.getSnapshot(): Snapshot                 // referentially stable between changes
study.consent(): Promise<void>                // logs consent_given, fetches start info (list, open), -> instructions or closed
study.answerComprehension(k1: string, k2: string): void   // correct = k1 'b' and k2 'b' -> practice; attempt 0 wrong -> retry with failed flag; attempt 1 wrong -> failed
study.startPractice(): void                   // only in practice_intro (never emitted)
study.nextFromPracticeDone(): void            // -> topics (pre_task) or the block 1 intro
study.startBlock(): void                      // block_intro -> first trial of the block
study.setScale(i: number, v: Likert): void    // block_scale item i (0..7)
study.submitScale(): void                     // needs all 8 items; stores the block row, then attention check (after block 1), block 2 intro, or questionnaire
study.setTopic(id: string, v: Likert): void
study.startTrials(): void                     // after topics screen (all 8 answered) -> block 1 intro; in phase resume it acts as continueSession()
study.continueSession(): void                 // phase resume -> next trial / attention / questionnaire; logs resume {continued:true}
study.rate(field: 'familiarity', v: Likert): void                  // step A only
study.unlockSources(): void                   // step A -> B (needs the rating); logs rating_submit, rating_ms
study.panelToggle(open: boolean): void        // logs panel_expand / panel_collapse; ignored in a block without the panel
study.lockedChipClick(n: number): void        // locked chip click in step A (logged, counted, opens nothing)
study.sourceLink(n: number, e: MouseEvent|PointerEvent|KeyboardEvent, type: 'click'|'auxclick'|'contextmenu'): void  // step B link
study.choose(d: 'accept'|'reject'): void      // step B
study.confirm(): void                         // step B, needs a choice
study.answerAttention(v: number): void        // instructed-response item after the block 1 scale: logs, no exclusion; then the block 2 intro
study.setAnswer(name: string, v: string | number | string[]): void   // questionnaire field; invalid values are ignored
study.nextPage(): void; study.prevPage(): void  // nextPage validates required fields -> sets missing, else advances; last page -> debrief + submit
study.observeArea(name: 'question'|'answer'|'sources'|'trace'|'rating'|'decision', el: Element | null): void  // exposure (IntersectionObserver); null removes it (call on unmount)
study.aboutToggle(open: boolean): void        // ADDED: logs about_toggle for the consent page section
study.downloadJson(): void
study.resend(): void                          // retry failed submit
study.dispose(): void                         // ADDED: removes listeners (tests, hot reload)
```
`sourceLink`: for `click`, `ctrl/meta/shift` => `how = modified_click`; for `auxclick` only the middle button counts (`middle_click`); `contextmenu` logs `source_link_contextmenu` and is not logged a second time by the document listener when the same event object (or its `nativeEvent`) reaches the document, so call it synchronously from the link's own handler (`e.nativeEvent` is fine). Ignored outside step B.
Elements carry `data-area="question|answer|sources|trace|rating|decision|panel|other"`; the select/copy/contextmenu loggers use `closest('[data-area]')`, `other` when none.

## Questionnaire (3 pages, answers keyed by name)
Page 1 (open-ended, strings, max 600 chars): `decide_sources` ("How did you decide whether to look at the sources?"), `trace_use` (asked of everyone: "What did you use the Reasoning panel for?"), `study_about` ("In your own words, what do you think this study was about?") in a per-session random order that is drawn once, stored in the session (`qorder`) and recorded as `q_open_order`; then `comment` (optional, always last).
Page 2: `habit_check` never|rarely|sometimes|often|always ("How often do you click on sources in AI answers?", options still to be aligned with Hoelig et al. 2026), `ai_use` never|lt_monthly|monthly|weekly|daily, `lookup` no|once|several, `panel_part` part1|part2|both|neither|unsure (manipulation check: in which part the Reasoning panel was shown), `attention_q` number 1..5 (instructed response, correct = 2 "Somewhat disagree", logged only).
Page 3: `age` 18-24|25-34|35-44|45-54|55-64|65+|na, `education` secondary|vocational|bachelor|master|doctorate|other|na, `english` basic|intermediate|advanced|native.
Required: all closed items; open items except `comment` (white space only does not count). `gender` is dropped. The UI owns labels and option texts; the core owns names, values and the rules.
`setAnswer` on an open field never logs the text: `q_answer {field, chars}` (throttled to once per 2 s per field, plus when the field becomes empty or non-empty and when the page is left). Closed fields log `q_answer {field, value}`.
Attention check (`snapshot.attention`): prompt "To show that you are reading, please select 'Somewhat agree'", options 1 Strongly disagree .. 5 Strongly agree, correct = 4. Logged as `attention_check {value, ok, after_trial, rt_ms}`; stored in the session record as `attention_check`, `attention_check_ok`; `attention_q_ok` for the questionnaire item.

## Logging
Port of everything in `app.js` that still applies: events with `seq`, `t`, `wall`, `trial`, `item`, `visible`; away accounting (hidden or unfocused; an absence starting within 2 s of a source link click belongs to that article, sticky after modified or middle clicks until the next absence or the end of the trial); device, viewport, zoom, connectivity and error events; select/copy/contextmenu with area; exposure; pagehide beacon; persistence and reload recovery (`restarts` per trial; link clicks, menus, away time, locked chip clicks and panel expansions/time of the earlier attempt still count); payload trimming at 270000 characters (LOW events first, then everything except CORE, then no events); post with 3 attempts; final record kept in localStorage until confirmed; resend at the next visit. The reader overlay and German texts are gone.
Events of v4: `device`, `session_start`, `screen`, `consent_given`, `start_info`, `comprehension`, `trial_start`, `trial_restart`, `topic_rating`, `rating_change`, `rating_submit{familiarity,rating_ms}`, `scale_answer{block,item,value,prev}`, `scale_submit{block,trace,scale_ms}`, `panel_expand|panel_collapse{step,rated,expansions[,ms_a,ms_b]}`, `chip_locked_click{n}`, `source_link_click{source,how,url,via,step:'B'}`, `source_link_contextmenu`, `source_link_return`, `decision_select`, `decision_confirm`, `trial_end{...,view_ms,first_seen_ms}`, `attention_check`, `q_answer`, `questionnaire_submit`, `session_end`, `resume`, `device_gate`, `about_toggle`, `away_start|away_end`, `visibility`, `window_blur|window_focus`, `viewport`, `zoom`, `connectivity`, `client_error`, `text_select`, `copy`, `contextmenu`, `pagehide`, `pageshow`. LOW (dropped first): `text_select copy contextmenu viewport zoom connectivity visibility window_blur window_focus chip_locked_click`.

Trial row (`TRIAL_COLS`, one per non-practice trial, key order = sheet column order): `session_id list block trial_index item group trace supported key decision correct opened_any verification_success familiarity rating_ms step_b_ms first_choice_ms trial_ms decision_changes n_chip_locked_clicks panel_expansions panel_expanded_ms panel_expanded_a_ms panel_expanded_b_ms panel_before_rating panel_after_rating n_link_clicks n_link_menu n_links_distinct link_order link_away_ms away_ms n_away restarts`. `trace` is the trace flag of the block the trial belongs to. Block row (`BLOCK_COLS`, sheet `blocks`, one per participant and block): `session_id list block trace trust_1 .. trust_8 scale_ms`, raw 1..5 answers of the Hoffman et al. (2023) items in the order of `COPY.scale.items`. Dropped from v2: reader fields (`n_sources_distinct`, `n_source_opens`, `open_order`, `source_open_ms`, `source_visible_ms`, `max_scroll`) and the language fields.
A session of another major version (`sv` of the stored session, first part of `STUDY_VERSION`) is not resumed; the page starts a new one. `?reset` is removed from the address bar after it has been used, so that a reload does not start another session. Analysis notes: `opened_any` counts clicks on the source links in step B and misses openings that went through the right-click menu (`n_link_menu` counts those; use it for a sensitivity analysis); rows of `blocks` of participants who left early stay in the sheet, so join `blocks` to `sessions` and filter on `final` before analysis; item 6 of the trust scale is reversed in the analysis (`6 - trust_6`), and the order term comes from `trace_first` (or `block` and `trace` of a trial row).
Session record (`meta`): `session_id study_version items_version list trace_first set unsupported_group item_swap topic_knowledge_mode device_gate (config flag 0|1) q_open_order src started_at n_trials_done`, totals (`SUM_COLS`: `n_correct n_accept n_trials_source_opened n_trials_link_clicked n_link_clicks n_link_menu n_chip_locked_clicks n_panel_expansions panel_expanded_ms n_restarts link_away_ms away_ms n_unsupported_rejected n_verification_success attention_check attention_check_ok attention_q_ok trials_ms duration_ms n_events`), plus `seed preview user_agent screen window language tz_offset_min final events_dropped`. The body of a post also carries `blocks` (the finished block rows). `questionnaire` holds the 12 keys (`Q_COLS`), `""` where a field does not apply. `study_version` from `CONFIG.STUDY_VERSION`, `items_version` from the bundled items file.

## Endpoint (apps-script.gs, api 8)
Column lists are in `columns.ts` and in the script; `tests/apps-script.test.ts` compares them and writes a payload through the script with mocked Sheets services. Sheet headers are strict: sheets written by api 6 or api 7 must be renamed or deleted before the first submission. Api 8 adds the sheet `blocks` (the rows of the session are deleted and written again with every partial and the final post).

## Files you own / tests
`src/core/*.ts`, this file, `tests/*`, `../../apps-script.gs`. Do NOT touch `src/components`, `src/App.tsx`, `src/index.css`, `src/data/*`.
Run from `web/`: `node --test tests/` (entry `tests/index.js` imports all files in one process; Node 22 resolves a directory argument as a module) or `node --test` (each `*.test.ts` in its own process).
