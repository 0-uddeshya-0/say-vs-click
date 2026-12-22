/**
 * Data endpoint and admin backend for the study (Google Apps Script, free).
 *
 * api 9 (study v4, React app, within-participants: two blocks of four questions, the Reasoning panel in one block only, a trust scale after each block).
 * The item bank is bundled in the app, so `items`, `practice` and `items_version` of the start response
 * are null until an item set has been saved from the old admin page; the app ignores them. The sheet headers changed with this version
 * (trials: block added, trust removed; sessions: trace replaced by trace_first, item_swap added, panel_seen replaced by panel_part; new sheet "blocks"):
 * sheets written by an earlier version are refused (see sheet_); setupSheets renames them and creates new ones.
 * api 9 changed the questionnaire columns (open_why and skip_why replace decide_sources; lookup and panel_part removed) and added the
 * readable sheets "overview", "answers" and "codebook", which the script writes from the data sheets.
 *
 * Participants (no key needed)
 *   GET  ?action=start   -> { open, list, items, practice, items_version }
 *                           list is handed out in rotation (0..15) so the sixteen lists fill evenly. It decodes to four bits in the app:
 *                           trace block first = list & 1, set = (list >> 1) & 1, unsupported group = set * 2 + ((list >> 2) & 1),
 *                           item half in the trace block = (list >> 3) & 1.
 *   POST (session JSON)  -> writes the sheets "sessions" (one row per participant, with totals),
 *                           "trials" (one row per question), "blocks" (one row per block with the eight trust items) and "events" (every logged action).
 *                           A participant who leaves early leaves a row in "sessions" (final = FALSE) and the finished
 *                           trials in "trials_partial"; both are replaced by the complete record if it arrives later.
 *
 * Admin (POST with { action, key, ... }; key = script property ADMIN_KEY)
 *   admin_ping, admin_get_items, admin_save_items, admin_data, admin_set_open
 *
 * Editor only (Run menu, never reachable through the web app): setupSheets, selfTest, refreshViews, resetStudyLogsPreview, resetStudyLogs.
 *   resetStudyLogs empties the data sheets after test submissions, so that collection starts clean (see "reset after testing" below).
 *
 * Setup: README.md, section "Data endpoint". The admin key is NOT stored in this file, because the
 * repository is public. Set it under Project Settings > Script Properties > ADMIN_KEY (12+ characters).
 */
const SPREADSHEET_ID = '';   // leave '' when the script is bound to the sheet

// One row per non-practice trial. Order = the key order of the row built in the app (src/core/trial.ts, src/core/columns.ts).
const TRIAL_COLS = ['session_id','list','block','trial_index','item','group','trace','supported','key','decision','correct','opened_any','verification_success',
  'familiarity','rating_ms','step_b_ms','first_choice_ms','trial_ms','decision_changes','n_chip_locked_clicks',
  'panel_expansions','panel_expanded_ms','panel_expanded_a_ms','panel_expanded_b_ms','panel_before_rating','panel_after_rating',
  'n_link_clicks','n_link_menu','n_links_distinct','link_order','link_away_ms','away_ms','n_away','restarts'];
// One row per block (src/core/columns.ts). trust_1..trust_8 are the items of the trust scale, 1 = disagree strongly, 5 = agree strongly, stored as answered.
const BLOCK_COLS = ['session_id','list','block','trace','trust_1','trust_2','trust_3','trust_4','trust_5','trust_6','trust_7','trust_8','scale_ms'];
// questionnaire answers (the object "questionnaire" of the record); attention_q is a number 1..5, the others are text
const Q_COLS = ['study_about','open_why','skip_why','trace_use','comment','habit_check','ai_use','attention_q','age','education','english'];
// totals per participant, computed in the browser from the trial rows
const SUM_COLS = ['n_correct','n_accept','n_trials_source_opened','n_trials_link_clicked','n_link_clicks','n_link_menu','n_chip_locked_clicks',
  'n_panel_expansions','panel_expanded_ms','n_restarts','link_away_ms','away_ms','n_unsupported_rejected','n_verification_success',
  'attention_check','attention_check_ok','attention_q_ok','trials_ms','duration_ms','n_events'];
// fields of "meta" that are stored between the final flag and the totals
const META_COLS = ['study_version','items_version','list','trace_first','set','unsupported_group','item_swap','topic_knowledge_mode','device_gate','q_open_order','src','started_at','n_trials_done'];
// the position of received_at, session_id and final is fixed: findRow_ reads column 2, submit_ reads and sets column 3
const SESSION_COLS = ['received_at','session_id','final'].concat(META_COLS).concat(SUM_COLS).concat(['window','user_agent']).concat(Q_COLS).concat(['raw_json']);
const EVENT_COLS = ['session_id','seq','t','wall','trial','item','type','visible','payload_json'];
// Columns that hold text. They are formatted as plain text before writing, so that the sheet stores "18-24", "1/2",
// a time stamp or a comment starting with "=" exactly as received and does not turn it into a date, a number or a formula.
const TEXT_COLS = ['received_at','session_id','final','study_version','items_version','topic_knowledge_mode','q_open_order','src','started_at','window','user_agent',
  'study_about','open_why','skip_why','trace_use','comment','habit_check','ai_use','age','education','english','raw_json',
  'item','key','decision','link_order','wall','type','payload_json'];
const MAX_POST = 300000;     // characters; a complete record with all events is usually 60,000 to 150,000; the page trims event types of lower priority above 270,000
const ITEM_COLS = ['saved_at','version','note','n_chunks'];
const CHUNK = 40000;         // a cell holds at most 50,000 characters

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || '';
    if (action === 'start') return out_(start_());
    return out_({ ok: true, service: 'study endpoint', api: 9 });
  } catch (err) { return out_({ ok: false, error: String(err) }); }
}

function doPost(e) {
  try {
    if (e.postData.contents.length > MAX_POST) return out_({ ok: false, error: 'too large' });
    var data = JSON.parse(e.postData.contents);
    var action = data.action || 'submit';
    if (action === 'submit') return out_(submit_(data));
    if (!auth_(data)) return out_({ ok: false, error: 'auth' });
    if (action === 'admin_ping') return out_({ ok: true, open: isOpen_() });
    if (action === 'admin_get_items') return out_(adminGetItems_());
    if (action === 'admin_save_items') return out_(adminSaveItems_(data));
    if (action === 'admin_data') return out_(adminData_(data));
    if (action === 'admin_set_open') { props_().setProperty('STUDY_OPEN', data.open ? 'true' : 'false'); return out_({ ok: true, open: isOpen_() }); }
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) { return out_({ ok: false, error: String(err) }); }
}

// ---------------------------------------------------------------- participants
function start_() {   // the list rotation (n % 16) is the only part the app uses
  if (!isOpen_()) return { ok: true, open: false, api: 9 };
  var bad = headerProblem_();   // sheets of an older script version would refuse every final record; the study stays closed instead of losing sessions
  if (bad) return { ok: true, open: false, api: 9, error: bad };
  var p = props_(), n = 0, lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { n = parseInt(p.getProperty('N_STARTED') || '0', 10); p.setProperty('N_STARTED', String(n + 1)); }
  finally { lock.releaseLock(); }
  var cur = currentItems_();
  return { ok: true, open: true, api: 9, list: n % 16, items: cur ? cur.items : null, practice: cur ? cur.practice : null, items_version: cur ? cur.version : null };
}

/** Name of the first existing sheet whose header differs from this script version, else ''. */
function headerProblem_() {
  var ss = ss_(), want = { sessions: SESSION_COLS, trials: TRIAL_COLS, trials_partial: TRIAL_COLS, blocks: BLOCK_COLS, events: EVENT_COLS };
  for (var name in want) {
    var sh = ss.getSheetByName(name);
    if (sh && sh.getLastRow() > 0) grow_(sh, 1, want[name].length);
    if (sh && sh.getLastRow() > 0 && sh.getRange(1, 1, 1, want[name].length).getValues()[0].join('|') !== want[name].join('|')) return name;
  }
  return '';
}

function submit_(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var m = data.meta || {}, q = data.questionnaire || {}, ss = ss_();
    if (!m.session_id) return { ok: false, error: 'no session id' };
    if (m.study_version !== 'selftest' && String(m.study_version || '').indexOf('v4') !== 0) return { ok: false, error: 'study version' };   // records of the earlier between-participants versions are refused
    if (data.blocks !== undefined && !Array.isArray(data.blocks)) return { ok: false, error: 'blocks' };
    var sessions = sheet_(ss, 'sessions', SESSION_COLS), part = sheet_(ss, 'trials_partial', TRIAL_COLS);
    var isFinal = m.final === true;
    var row = findRow_(sessions, m.session_id);
    if (row && String(sessions.getRange(row, 3).getValue()).toLowerCase() === 'true') return { ok: true, duplicate: true };   // a retried or late submission is stored once
    var raw = JSON.stringify({ meta: m, questionnaire: q, trials: data.trials || [], blocks: data.blocks || [] });   // the events have their own sheet; a cell holds at most 50,000 characters
    if (raw.length > CHUNK) raw = raw.slice(0, CHUNK);
    var vals = SESSION_COLS.map(function (k) {   // built column by column, so that the row always has the order of SESSION_COLS
      if (k === 'received_at') return new Date().toISOString();
      if (k === 'final') return 'FALSE';        // the final flag is set last, when everything else is stored
      if (k === 'raw_json') return raw;
      var v = Q_COLS.indexOf(k) >= 0 ? q[k] : m[k];
      return v === undefined || v === null ? '' : v;
    });
    if (row) put_(sessions, row, [vals], SESSION_COLS); else { put_(sessions, sessions.getLastRow() + 1, [vals], SESSION_COLS); row = sessions.getLastRow(); }
    var trialRows = (data.trials || []).map(function (r) { return TRIAL_COLS.map(function (k) { return r[k] === undefined ? '' : r[k]; }); });
    var blockRows = (data.blocks || []).map(function (r) { return BLOCK_COLS.map(function (k) { return r[k] === undefined ? '' : r[k]; }); });
    var bl = sheet_(ss, 'blocks', BLOCK_COLS);
    deleteRows_(bl, m.session_id, 1); put_(bl, bl.getLastRow() + 1, blockRows, BLOCK_COLS);   // completed blocks are stored with a partial record too, and replaced by the final record
    if (isFinal) {
      var tr = sheet_(ss, 'trials', TRIAL_COLS), ev = sheet_(ss, 'events', EVENT_COLS);
      deleteRows_(tr, m.session_id, 1); deleteRows_(ev, m.session_id, 1);   // leftovers of an earlier attempt that stopped halfway
      put_(tr, tr.getLastRow() + 1, trialRows, TRIAL_COLS);
      put_(ev, ev.getLastRow() + 1, (data.events || []).map(function (e2) {
        return [m.session_id, e2.seq, e2.t, e2.wall, e2.trial === null ? '' : e2.trial, e2.item || '', e2.type, e2.visible, e2.payload ? JSON.stringify(e2.payload) : '']; }), EVENT_COLS);
      deleteRows_(part, m.session_id, 1);                // the complete record replaces the partial one
      sessions.getRange(row, 3).setNumberFormat('@').setValue('TRUE');   // the final flag is stored as the text TRUE / FALSE, whatever format the sheet has
      SpreadsheetApp.flush();
    } else {
      deleteRows_(part, m.session_id, 1);                // a partial record is rewritten on every partial submission
      put_(part, part.getLastRow() + 1, trialRows, TRIAL_COLS);
    }
    return { ok: true };
  } finally { try { lock.releaseLock(); } catch (e2) {} }
}
/** Row number (1-based) of a session in the sheet "sessions", or 0. */
function findRow_(sh, id) {
  if (sh.getLastRow() < 2) return 0;
  var ids = sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}
/** Deletes all rows of a session (id in column col, 1-based) from a sheet. Neighbouring rows are deleted in one call. */
function deleteRows_(sh, id, col) {
  var last = sh.getLastRow();
  if (last < 2) return;
  if (sh.getMaxRows() <= last) sh.insertRowsAfter(sh.getMaxRows(), 1);   // a sheet must keep one row below the frozen header
  var ids = sh.getRange(2, col, last - 1, 1).getValues(), end = -1;
  for (var i = ids.length - 1; i >= -1; i--) {
    var hit = i >= 0 && String(ids[i][0]) === String(id);
    if (hit && end < 0) end = i;
    if (!hit && end >= 0) { sh.deleteRows(i + 3, end - i); end = -1; }
  }
}

// ---------------------------------------------------------------- admin
function auth_(d) { var k = props_().getProperty('ADMIN_KEY'); return !!k && k.length >= 12 && d.key === k; }
function isOpen_() { return props_().getProperty('STUDY_OPEN') !== 'false'; }

function currentItems_() {
  var sh = ss_().getSheetByName('items');
  if (!sh || sh.getLastRow() < 2) return null;   // header only: no item set saved yet
  var row = sh.getRange(sh.getLastRow(), 1, 1, sh.getLastColumn()).getValues()[0];
  var n = parseInt(row[3], 10), json = '';
  for (var i = 0; i < n; i++) json += row[4 + i];
  var obj = JSON.parse(json);
  return { version: row[1], saved_at: row[0], note: row[2], items: obj.items, practice: obj.practice };
}

function adminGetItems_() {
  var cur = currentItems_(), history = [], sh = ss_().getSheetByName('items');
  if (sh && sh.getLastRow() > 1) history = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().map(function (r) { return { saved_at: r[0], version: r[1], note: r[2] }; });
  return { ok: true, current: cur, history: history };
}

function adminSaveItems_(data) {
  if (!data.items || data.items.length !== 16) return { ok: false, error: 'an item set needs 16 items' };
  var json = JSON.stringify({ items: data.items, practice: data.practice || null });
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, json, Utilities.Charset.UTF_8);
  var hex = digest.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('').slice(0, 8);
  var version = 'r-' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmm') + '-' + hex;
  var chunks = [];
  for (var i = 0; i < json.length; i += CHUNK) chunks.push(json.slice(i, i + CHUNK));
  var sh = ss_().getSheetByName('items') || ss_().insertSheet('items');
  if (sh.getLastRow() === 0) { sh.appendRow(ITEM_COLS.concat(['json_1', 'json_2', 'json_3', 'json_4'])); sh.setFrozenRows(1); }
  var itemRow = [new Date().toISOString(), version, String(data.note || ''), chunks.length].concat(chunks);
  var target = sh.getRange(sh.getLastRow() + 1, 1, 1, itemRow.length);
  target.setNumberFormat('@');                         // plain text: a chunk that starts with = + - @ or a digit is stored as it is
  target.setValues([itemRow]);
  return { ok: true, version: version };
}

function adminData_(data) {
  var name = data.sheet;
  if (['sessions', 'trials', 'trials_partial', 'blocks', 'events'].indexOf(name) < 0) return { ok: false, error: 'unknown sheet' };
  var sh = ss_().getSheetByName(name);
  if (!sh || sh.getLastRow() < 1) return { ok: true, header: [], rows: [] };
  var values = sh.getDataRange().getValues(), header = values.shift();
  if (name === 'sessions') { var cut = header.indexOf('raw_json'); if (cut >= 0) { header = header.slice(0, cut); values = values.map(function (r) { return r.slice(0, cut); }); } }
  if (name === 'events' && data.session_id) values = values.filter(function (r) { return r[0] === data.session_id; });
  return { ok: true, header: header, rows: values, n_started: parseInt(props_().getProperty('N_STARTED') || '0', 10), open: isOpen_() };
}

// ---------------------------------------------------------------- helpers
function props_() { return PropertiesService.getScriptProperties(); }
function ss_() { return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }
/** Returns the sheet, creating it with its header. An existing sheet with a different header (older script version) is refused instead of being filled with shifted columns. */
function sheet_(ss, name, cols) {
  var sh = ss.getSheetByName(name); if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) { sh.appendRow(cols); style_(sh, cols); }
  else if ((grow_(sh, 1, cols.length), sh.getRange(1, 1, 1, cols.length).getValues()[0].join('|') !== cols.join('|'))) throw new Error('The header of the sheet "' + name + '" does not match this script version. Rename or delete the sheet, then run selfTest again.');
  return sh;
}
/** A new sheet has 1,000 rows and 26 columns; a range outside the grid cannot be written, so the grid is enlarged first. */
function grow_(sh, rows, cols) {
  if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows() + 500);
  if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
}
/** Writes rows starting at row `start`. Columns named in TEXT_COLS are formatted as plain text first. */
function put_(sh, start, rows, cols) {
  if (!rows.length) return;
  grow_(sh, start + rows.length - 1, cols.length);
  var n = rows.length, i = 0, isText = cols.map(function (c) { return TEXT_COLS.indexOf(c) >= 0; });
  while (i < cols.length) {                                  // one formatting call per run of neighbouring text columns
    if (!isText[i]) { i++; continue; }
    var j = i; while (j + 1 < cols.length && isText[j + 1]) j++;
    sh.getRange(start, i + 1, n, j - i + 1).setNumberFormat('@');
    i = j + 1;
  }
  sh.getRange(start, 1, n, cols.length).setValues(rows.map(function (r) { return r.map(function (v, k) { return isText[k] ? (v === null || v === undefined ? '' : guard_(String(v))) : safe_(v); }); }));
  SpreadsheetApp.flush();
}
/** Text that begins with = + - or @ is stored with one leading space: setValues reads a leading "=" as a formula even in a plain-text cell. */
function guard_(v) { return /^[=+\-@]/.test(v) ? ' ' + v : v; }
/** In a column that is not text, a string must still never be read as a formula. */
function safe_(v) { return (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/**
 * Run once from the editor (Run > selfTest) after pasting the script. It writes a partial record, the final record and a
 * repeated final record under a test session id, reads the cells back, deletes the test rows and logs the result.
 * Every line must end in true. A line that ends in false also shows what the sheet returned, so that the cause can be read from the log.
 */
function selfTest() {
  var id = 'selftest-' + Date.now(), ss = ss_(), res = [], sh = null, row = 0;
  var show = function (v) { return JSON.stringify(v) + ' (' + typeof v + ')'; };
  var flag = function (v) { return String(v).toLowerCase(); };
  var check = function (name, ok, got) { res.push(name + ': ' + (ok === true ? 'true' : 'false  <- read back: ' + got)); };
  try {
    var q = { age: '18-24', comment: '=1+1', decide_sources: 'a|b', attention_q: 4 };
    var t = { session_id: id, list: 0, block: 1, trial_index: 1, item: 'x', decision: 'accept', link_order: '1' };
    var b1 = { session_id: id, list: 0, block: 1, trace: 1, trust_1: 4, trust_2: 3, trust_3: 5, trust_4: 4, trust_5: 2, trust_6: 1, trust_7: 3, trust_8: 4, scale_ms: 9000 };
    var meta = { session_id: id, final: false, study_version: 'selftest', list: 0, n_trials_done: 1, started_at: '2026-01-02T03:04:05.000Z', src: '1/2', n_events: 1 };
    var r1 = submit_({ meta: meta, trials: [t], blocks: [b1], events: [], questionnaire: q });
    sh = ss.getSheetByName('sessions'); row = findRow_(sh, id);
    var cells = row ? sh.getRange(row, 1, 1, SESSION_COLS.length).getValues()[0] : [];
    var cell = function (name) { return cells[SESSION_COLS.indexOf(name)]; };
    check('partial record stored with final = FALSE', r1.ok === true && row > 0 && flag(cell('final')) === 'false', JSON.stringify(r1) + ', row ' + row + ', final ' + show(cell('final')));
    check('partial trials stored', ss.getSheetByName('trials_partial').getLastRow() > 1, 'trials_partial has ' + ss.getSheetByName('trials_partial').getLastRow() + ' rows');
    meta.final = true;
    var r2 = submit_({ meta: meta, trials: [t], blocks: [b1], events: [{ seq: 1, t: 0, wall: '2026-01-02T03:04:06.000Z', trial: null, item: null, type: 'selftest', visible: true, payload: null }], questionnaire: q });
    cells = sh.getRange(row, 1, 1, SESSION_COLS.length).getValues()[0];
    check('final record stored with final = TRUE', r2.ok === true && flag(cell('final')) === 'true', JSON.stringify(r2) + ', final ' + show(cell('final')));
    check('text cell 18-24 stays text', cell('age') === '18-24', show(cell('age')) + ', number format ' + formatOf_(sh, row, SESSION_COLS.indexOf('age') + 1));
    check('text cell =1+1 stays text (stored with one leading space)', String(cell('comment')).trim() === '=1+1', show(cell('comment')));
    check('text cell 1/2 stays text', cell('src') === '1/2', show(cell('src')));
    check('time stamp stays text', cell('started_at') === '2026-01-02T03:04:05.000Z', show(cell('started_at')));
    check('numbers stay numbers', cell('attention_q') === 4, show(cell('attention_q')));
    var nPart = countRows_(ss.getSheetByName('trials_partial'), id), nTr = countRows_(ss.getSheetByName('trials'), id), nEv = countRows_(ss.getSheetByName('events'), id);
    var nBl = countRows_(ss.getSheetByName('blocks'), id);
    check('partial trials removed, final trials, blocks and events stored', nPart === 0 && nTr === 1 && nEv === 1 && nBl === 1, 'trials_partial ' + nPart + ', trials ' + nTr + ', blocks ' + nBl + ', events ' + nEv);
    var r3 = submit_({ meta: meta, trials: [t], blocks: [b1], events: [], questionnaire: q });
    check('repeated final record is reported as duplicate', r3.ok === true && r3.duplicate === true, JSON.stringify(r3));
    var k = props_().getProperty('ADMIN_KEY');
    check('admin key set (12+ characters)', !!k && k.length >= 12, k ? 'length ' + k.length : 'not set');
  } catch (err) {
    res.push('error during the test: false  <- ' + err);
  } finally {
    try {
      if (sh) deleteRows_(sh, id, 2);
      ['trials', 'trials_partial', 'blocks', 'events'].forEach(function (n) { var x = ss.getSheetByName(n); if (x) deleteRows_(x, id, 1); });
      check('test rows deleted', !sh || findRow_(sh, id) === 0, 'rows left');
      refreshViews();
    } catch (err2) { res.push('clean-up: false  <- ' + err2); }
  }
  Logger.log(res.join('\n'));
  Logger.log(res.every(function (l) { return /: true$/.test(l); }) ? 'SELF TEST PASSED' : 'SELF TEST FAILED - see the lines that end in false');
}
function formatOf_(sh, row, col) { try { return sh.getRange(row, col).getNumberFormat(); } catch (e) { return 'unknown'; } }
function countRows_(sh, id) {
  if (sh.getLastRow() < 2) return 0;
  return sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().filter(function (r) { return String(r[0]) === String(id); }).length;
}

// ---------------------------------------------------------------- reset after testing
// Editor only: doGet and doPost never call these functions, so nobody can trigger a reset through the web address.
var RESET_SHEETS = ['sessions', 'trials', 'trials_partial', 'blocks', 'events'];
/** Logs how many data rows each sheet holds and the state of the guards. Changes nothing. Run this before resetStudyLogs. */
function resetStudyLogsPreview() {
  var ss = ss_(), p = props_(), lines = [];
  RESET_SHEETS.forEach(function (n) { var sh = ss.getSheetByName(n); lines.push(n + ': ' + (sh ? Math.max(0, sh.getLastRow() - 1) : 0) + ' data rows'); });
  lines.push('N_STARTED (participants handed a list): ' + (p.getProperty('N_STARTED') || '0'));
  lines.push('STUDY_OPEN: ' + (isOpen_() ? 'true' : 'false'));
  lines.push('RESET_CONFIRM is ' + (p.getProperty('RESET_CONFIRM') === 'reset' ? 'set, resetStudyLogs will delete the rows above' : 'not set, resetStudyLogs will refuse to run'));
  Logger.log(lines.join('\n'));
}
/**
 * Deletes every data row of "sessions", "trials", "trials_partial", "blocks" and "events" and sets the participant counter N_STARTED to 0, so that the
 * first real participant gets list 0 again. Header rows, the "items" sheet, ADMIN_KEY and STUDY_OPEN stay as they are.
 * Guards: the script property RESET_CONFIRM must be the word reset (Project Settings > Script Properties). It is cleared when the run ends,
 * so every reset needs a new confirmation. A copy of the whole spreadsheet is made in Drive first; the log shows where. Cannot be undone otherwise.
 * Run it after the last test submission on the deployed page and before the link goes to the first participant.
 */
function resetStudyLogs() {
  var p = props_(), ss = ss_();
  if (p.getProperty('RESET_CONFIRM') !== 'reset') throw new Error('Not run. Set the script property RESET_CONFIRM to the word reset, then run resetStudyLogs again. Run resetStudyLogsPreview to see what would be deleted.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var res = [];
  try {
    var backup = ss.copy(ss.getName() + ' - backup before reset ' + new Date().toISOString());
    res.push('backup copy: ' + (backup && backup.getUrl ? backup.getUrl() : 'made'));
    RESET_SHEETS.forEach(function (n) {
      var sh = ss.getSheetByName(n), last = sh ? sh.getLastRow() : 0;
      if (last > 1) { sh.getRange(2, 1, last - 1, Math.max(1, sh.getLastColumn())).clearContent(); }
      res.push(n + ': ' + Math.max(0, last - 1) + ' data rows deleted');
    });
    p.setProperty('N_STARTED', '0');
    res.push('N_STARTED set to 0');
    refreshViews();
  } finally { p.setProperty('RESET_CONFIRM', ''); lock.releaseLock(); }
  Logger.log(res.join('\n'));
  Logger.log('RESET DONE. The study is ' + (isOpen_() ? 'open' : 'closed (STUDY_OPEN is false)') + '.');
}

// ---------------------------------------------------------------- presentation: formatting and the readable sheets
// "overview", "answers" and "codebook" are written from the data sheets and can be deleted or rebuilt at any time: menu Study > Refresh views
// in the spreadsheet, or Run > refreshViews. A submission does not rebuild them, so that it never waits for them.
// The analysis reads the data sheets "sessions", "trials", "blocks" and "events", never these three.
const HEAD_BG = '#1f2937', HEAD_FG = '#ffffff';
const WIDE_COLS = ['study_about','open_why','skip_why','trace_use','comment'];

/** Header row in bold on a dark fill, header and first column frozen, column widths by content. */
function style_(sh, cols) {
  var head = sh.getRange(1, 1, 1, cols.length);
  head.setFontWeight('bold').setBackground(HEAD_BG).setFontColor(HEAD_FG).setVerticalAlignment('middle');
  sh.setFrozenRows(1); sh.setFrozenColumns(1);
  cols.forEach(function (c, i) {
    var w = WIDE_COLS.indexOf(c) >= 0 ? 320 : (c === 'session_id' ? 130 : (c === 'raw_json' || c === 'payload_json' || c === 'user_agent' ? 220 : Math.max(80, String(c).length * 8 + 24)));
    sh.setColumnWidth(i + 1, w);
  });
}

/** Writes a whole readable sheet: header plus rows. */
function view_(ss, name, cols, rows, widths) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  var all = [cols].concat(rows);
  grow_(sh, all.length, cols.length);
  var range = sh.getRange(1, 1, all.length, cols.length);
  cols.forEach(function (c, i) {   // a column with any text is plain text; a column of numbers stays numeric and can be sorted
    if (rows.some(function (r) { return typeof r[i] !== 'number'; })) sh.getRange(1, i + 1, all.length, 1).setNumberFormat('@');
  });
  range.setValues(all.map(function (r) { return r.map(function (v) { return typeof v === 'number' ? v : guard_(String(v === undefined || v === null ? '' : v)); }); }));
  range.setVerticalAlignment('top').setWrap(true);
  style_(sh, cols);
  (widths || []).forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  return sh;
}

/** A data sheet as a list of objects keyed by the header. */
function rows_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), head = values.shift();
  return values.map(function (r) { var o = {}; head.forEach(function (h, i) { o[h] = r[i]; }); return o; });
}

/** Sessions that count as data: finished and not written by selfTest. */
function complete_(s) {
  return String(s.final).toLowerCase() === 'true' && String(s.session_id).indexOf('selftest-') !== 0;
}

/** Adds the menu "Study" when the spreadsheet is opened. */
function onOpen() { SpreadsheetApp.getUi().createMenu('Study').addItem('Refresh views', 'refreshViews').addToUi(); }

function refreshViews() {
  var ss = ss_(), sessions = rows_(ss, 'sessions'), done = sessions.filter(complete_), ids = {};
  done.forEach(function (s) { ids[s.session_id] = true; });
  var trials = rows_(ss, 'trials').filter(function (r) { return ids[r.session_id]; }), blocks = rows_(ss, 'blocks').filter(function (r) { return ids[r.session_id]; });

  var share = function (list, hit) { return list.length ? (Math.round(1000 * list.filter(hit).length / list.length) / 10) + ' %' : ''; };
  var mean = function (list) { return list.length ? String(Math.round(100 * list.reduce(function (a, b) { return a + b; }, 0) / list.length) / 100) : ''; };
  var by = function (trace) { return trials.filter(function (r) { return Number(r.trace) === trace; }); };
  var wrong = function (list) { return list.filter(function (r) { return Number(r.supported) === 0; }); };
  var right = function (list) { return list.filter(function (r) { return Number(r.supported) === 1; }); };
  var opened = function (r) { return Number(r.opened_any) === 1; }, rejected = function (r) { return r.decision === 'reject'; };
  // eight items, item 6 ("wary") reversed; the sheet "blocks" keeps the answers as given
  var trust = function (trace) { return blocks.filter(function (b) { return Number(b.trace) === trace; }).map(function (b) {
    var sum = 0; for (var i = 1; i <= 8; i++) sum += i === 6 ? 6 - Number(b['trust_' + i]) : Number(b['trust_' + i]); return sum / 8; }); };
  view_(ss, 'overview', ['measure', 'block with Reasoning panel', 'block without panel'], [
    ['Completed sessions, both blocks (test runs stay in until resetStudyLogs)', done.length, ''],
    ['Sessions started but not finished', sessions.filter(function (s) { return String(s.final).toLowerCase() !== 'true'; }).length, ''],
    ['Answers judged', by(1).length, by(0).length],
    ['Answers with at least one source opened (verification effort)', share(by(1), opened), share(by(0), opened)],
    ['Contradicted answers rejected (verification accuracy)', share(wrong(by(1)), rejected), share(wrong(by(0)), rejected)],
    ['Supported answers rejected', share(right(by(1)), rejected), share(right(by(0)), rejected)],
    ['Mean stated trust, 1 to 5 (item 6 reversed)', mean(trust(1)), mean(trust(0))],
    ['Note', 'Descriptive only. The tests of H1a to H3 are run from the data sheets (analysis.R).', '']], [380, 220, 220]);

  var cols = ['session_id', 'received_at', 'src', 'trace_first', 'answers_with_source_opened', 'n_link_clicks', 'n_panel_expansions', 'n_correct', 'n_unsupported_rejected', 'attention_ok']
    .concat(['open_why', 'skip_why', 'trace_use', 'study_about', 'comment']);
  view_(ss, 'answers', cols, done.map(function (s) {
    return [s.session_id, s.received_at, s.src, s.trace_first, s.n_trials_source_opened, s.n_link_clicks, s.n_panel_expansions, s.n_correct, s.n_unsupported_rejected,
      Number(s.attention_check_ok) === 1 && Number(s.attention_q_ok) === 1 ? 'yes' : 'no', s.open_why, s.skip_why, s.trace_use, s.study_about, s.comment]; }),
    [130, 170, 70, 80, 120, 90, 110, 80, 130, 90, 320, 320, 320, 260, 220]);

  if (!ss.getSheetByName('codebook')) view_(ss, 'codebook', ['sheet', 'column', 'meaning'], CODEBOOK, [120, 220, 640]);
}

/**
 * Run once after pasting a new script version: a data sheet whose header belongs to an older version is renamed (nothing is deleted),
 * the data sheets are created and formatted, and the readable sheets are built.
 */
function setupSheets() {
  var ss = ss_(), want = { sessions: SESSION_COLS, trials: TRIAL_COLS, blocks: BLOCK_COLS, events: EVENT_COLS, trials_partial: TRIAL_COLS };
  var stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  for (var name in want) {
    var sh = ss.getSheetByName(name), cols = want[name];
    if (sh && sh.getLastRow() > 0) grow_(sh, 1, cols.length);
    if (sh && sh.getLastRow() > 0 && (sh.getLastColumn() !== cols.length || sh.getRange(1, 1, 1, cols.length).getValues()[0].join('|') !== cols.join('|'))) {
      sh.setName(name + '_old_' + stamp); Logger.log('renamed the old sheet "' + name + '"');
    }
    style_(sheet_(ss, name, cols), cols);
  }
  var cb = ss.getSheetByName('codebook'); if (cb) ss.deleteSheet(cb);
  refreshViews();
  ['overview', 'answers', 'codebook'].forEach(function (n, i) { ss.setActiveSheet(ss.getSheetByName(n)); ss.moveActiveSheet(i + 1); });
  Logger.log('SHEETS READY. Run selfTest next.');
}

const CODEBOOK = [
  ['all', 'session_id', 'Random code of one participant. Links the rows of all sheets.'],
  ['all', 'note on readable sheets', '"overview", "answers" and "codebook" are written by the script. Analyse the data sheets, not these. Do not type codes into them: a refresh clears them.'],
  ['trials_partial', '(same columns as trials)', 'Answers of participants who left early. Not part of the analysis.'],
  ['sessions', 'received_at, started_at, duration_ms', 'Time the record was stored; time the session began; milliseconds from start to record.'],
  ['sessions', 'n_trials_done, n_events', 'Answers finished (8 = all); number of logged actions.'],
  ['sessions', 'study_version, items_version, topic_knowledge_mode, device_gate', 'Versions and settings of the study page.'],
  ['sessions', 'window, user_agent', 'Browser window size and browser identification.'],
  ['trials', '(one row per answer)', 'Eight rows per completed participant. The practice question is not included.'],
  ['trials', 'list', 'Counterbalancing list 0 to 15.'],
  ['trials', 'block, trial_index', 'Block 1 or 2; position 1 to 8 in the session.'],
  ['trials', 'item, group', 'Identifier of the question and its item group.'],
  ['trials', 'trace', '1 = a Reasoning panel was offered with this answer, 0 = not. Independent variable.'],
  ['trials', 'supported', '1 = the sources support the answer, 0 = the sources contradict it.'],
  ['trials', 'key, decision, correct', 'Correct answer to the question (yes/no); accept or reject; 1 = the decision was right.'],
  ['trials', 'opened_any', '1 = at least one source was opened before the decision was confirmed. Outcome of H1a (verification effort).'],
  ['trials', 'decision (supported = 0)', 'reject on a contradicted answer is the outcome of H1b (verification accuracy).'],
  ['trials', 'verification_success', '1 = contradicted answer rejected AND at least one source opened. Stricter than verification accuracy in H1b.'],
  ['trials', 'familiarity', 'Rating of topic familiarity, 1 = not at all, 5 = very familiar. Covariate.'],
  ['trials', 'rating_ms', 'Time from the question appearing to the familiarity rating being submitted.'],
  ['trials', 'step_b_ms', 'Time from the sources unlocking to the confirmed decision.'],
  ['trials', 'first_choice_ms, trial_ms', 'Time to the first click on accept or reject; total time on the answer.'],
  ['trials', 'decision_changes, n_chip_locked_clicks', 'Switches between accept and reject; clicks on a source while it was still locked.'],
  ['trials', 'panel_expansions', 'How often the Reasoning panel was opened.'],
  ['trials', 'panel_expanded_ms (a_ms, b_ms)', 'Time the panel was open with the page visible; a = before the sources unlocked, b = after.'],
  ['trials', 'panel_before_rating, panel_after_rating', '1 = the panel was open or opened before / after the familiarity rating.'],
  ['trials', 'n_link_clicks, n_links_distinct, link_order', 'Source clicks; different sources opened; order of clicks, e.g. 2>1.'],
  ['trials', 'n_link_menu', 'Right clicks on a source link (a tab may have been opened from the menu).'],
  ['trials', 'link_away_ms', 'Time the study page was in the background after a source click. Upper bound of reading time, not reading time.'],
  ['trials', 'away_ms, n_away, restarts', 'All time and number of departures from the page; reloads during the answer.'],
  ['blocks', '(one row per block)', 'Trust scale after each block of four answers (Hoffman et al. 2023, eight items).'],
  ['blocks', 'trust_1 to trust_8', '1 = disagree strongly, 5 = agree strongly, stored as answered. trust_6 is worded negatively: reverse it (6 minus value) before scoring.'],
  ['blocks', 'trace, scale_ms', '1 = the block had the Reasoning panel; time spent on the scale.'],
  ['sessions', 'final', 'TRUE = finished. FALSE = left early (its answers are in trials_partial).'],
  ['sessions', 'src', 'Recruitment channel from the link: prolific, public or empty.'],
  ['sessions', 'trace_first', '1 = the block with the Reasoning panel came first.'],
  ['sessions', 'set, unsupported_group, item_swap', 'Counterbalancing values derived from list.'],
  ['sessions', 'n_... and ..._ms totals', 'Sums over the eight rows in trials.'],
  ['sessions', 'attention_check, attention_check_ok', 'Answer to the check after block 1 (1 to 5) and whether it passed.'],
  ['sessions', 'attention_q, attention_q_ok', 'Answer to the check in the closing questionnaire and whether it passed.'],
  ['sessions', 'study_about', 'Open answer, asked first: what the study was about (awareness of the purpose).'],
  ['sessions', 'open_why', 'Open answer: what made the participant open a source.'],
  ['sessions', 'skip_why', 'Open answer: what was behind deciding without opening a source.'],
  ['sessions', 'trace_use', 'Open answer: what the participant did with the Reasoning panel, and why.'],
  ['sessions', 'q_open_order', 'Order in which open_why and skip_why were shown.'],
  ['sessions', 'habit_check', 'Self-reported habit of clicking sources in everyday use (never to always). Covariate.'],
  ['sessions', 'ai_use', 'How often an AI assistant is used (never to daily). Covariate.'],
  ['sessions', 'age, education, english, comment', 'Age group, highest education, self-rated reading of English, free comment.'],
  ['sessions', 'raw_json', 'The record as received, without events (backup).'],
  ['events', '(one row per logged action)', 'seq = order, t = milliseconds since the page loaded, wall = clock time (UTC), visible = page was visible.'],
  ['events', 'type, payload_json', 'Examples: source_link_click (which source), panel_expand, panel_collapse, decision_select, away_start, away_end, trial_end (time each region was on screen).']];
