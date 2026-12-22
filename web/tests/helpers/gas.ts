/* Runs apps-script.gs in a Node vm with mocked SpreadsheetApp, LockService, PropertiesService, ContentService. The mocks follow the
 * documented behaviour of the real services where the script depends on it: setValues checks the dimensions, a cell without the
 * plain-text format turns numbers, dates and booleans into non-strings, and a leading "=" always becomes a formula. */
import fs from "node:fs";
import vm from "node:vm";

export interface Formula { formula: string }
const coerce = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  if (/^=/.test(v)) return { formula: v } as Formula;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === "true";
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v);
  if (/^\d{1,4}[-/]\d{1,2}([-/]\d{1,4})?$/.test(v)) return new Date(0);
  return v;
};

export class MockSheet {
  name: string; rows: unknown[][] = []; fmt = new Map<string, string>(); frozen = 0; frozenCols = 0; maxRows = 1000; maxCols = 26; widths = new Map<number, number>();
  constructor(name: string) { this.name = name; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return this.rows.reduce((m: number, r) => Math.max(m, r.length), 0); }
  appendRow(v: unknown[]) { this.rows.push(v.slice()); this.maxRows = Math.max(this.maxRows, this.rows.length); this.maxCols = Math.max(this.maxCols, v.length); }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  insertRowsAfter(_after: number, n: number) { this.maxRows += n; }
  insertColumnsAfter(_after: number, n: number) { this.maxCols += n; }
  setFrozenColumns(n: number) { this.frozenCols = n; }
  setColumnWidth(c: number, w: number) { this.widths.set(c, w); }
  setName(n: string) { this.renamed?.(this.name, n); this.name = n; }
  renamed?: (from: string, to: string) => void;
  clear() { this.rows = []; this.fmt.clear(); }
  setFrozenRows(n: number) { this.frozen = n; }
  deleteRows(start: number, n: number) { this.rows.splice(start - 1, n); }
  /** getLastRow follows the content, so rows whose cells are all empty do not count (as in a real sheet). */
  trimBlankTail() { while (this.rows.length && this.rows[this.rows.length - 1].every((v) => v === "" || v === undefined)) this.rows.pop(); }
  getRange(r: number, c: number, nr = 1, nc = 1) {
    if (r + nr - 1 > this.maxRows || c + nc - 1 > this.maxCols) throw new Error("The coordinates of the range are outside the dimensions of the sheet.");
    return new MockRange(this, r, c, nr, nc);
  }
}
class MockRange {
  sh: MockSheet; r: number; c: number; nr: number; nc: number;
  constructor(sh: MockSheet, r: number, c: number, nr: number, nc: number) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  getValues() { const out: unknown[][] = []; for (let i = 0; i < this.nr; i++) { const row: unknown[] = []; for (let j = 0; j < this.nc; j++) row.push((this.sh.rows[this.r - 1 + i] ?? [])[this.c - 1 + j] ?? ""); out.push(row); } return out; }
  setNumberFormat(f: string) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.fmt.set((this.r + i) + "," + (this.c + j), f); return this; }
  getNumberFormat() { return this.sh.fmt.get(this.r + "," + this.c) ?? "General"; }
  setValues(vals: unknown[][]) {
    if (vals.length !== this.nr || vals.some((row) => row.length !== this.nc)) throw new Error("The number of rows/columns in the data does not match the range");
    vals.forEach((row, i) => { const target = (this.sh.rows[this.r - 1 + i] ??= []); row.forEach((v, j) => { const plain = this.sh.fmt.get((this.r + i) + "," + (this.c + j)) === "@"; target[this.c - 1 + j] = plain && !(typeof v === "string" && v[0] === "=") ? v : coerce(v); }); });
    return this;
  }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) { const row = this.sh.rows[this.r - 1 + i]; if (row) row[this.c - 1 + j] = ""; } this.sh.trimBlankTail(); return this; }
  setFontWeight() { return this; }
  setBackground() { return this; }
  setFontColor() { return this; }
  setVerticalAlignment() { return this; }
  setWrap() { return this; }
  getValue() { return this.getValues()[0][0]; }
  setValue(v: unknown) { return this.setValues([[v]]); }
}

export function loadScript(path = new URL("../../../apps-script.gs", import.meta.url).pathname) {
  const sheets = new Map<string, MockSheet>(), props = new Map<string, string>(), logs: string[] = [], copies: string[] = [];
  const ss = {
    getName: () => "Study data",
    copy: (name: string) => { copies.push(name); return { getUrl: () => "https://example.invalid/copy" }; },
    getSheetByName: (n: string) => sheets.get(n) ?? null,
    setActiveSheet: () => {}, moveActiveSheet: () => {},
    insertSheet: (n: string) => { const s = new MockSheet(n); s.renamed = (from, to) => { sheets.delete(from); sheets.set(to, s); }; sheets.set(n, s); return s; },
    deleteSheet: (s: MockSheet) => { sheets.delete(s.name); },
  };
  const ctx: Record<string, unknown> = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush: () => {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => { props.set(k, v); } }) },
    ContentService: { MimeType: { JSON: "JSON" }, createTextOutput: (s: string) => ({ content: s, setMimeType() { return this; } }) },
    Utilities: {}, Logger: { log: (s: string) => logs.push(String(s)) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path, "utf8"), ctx, { filename: "apps-script.gs" });
  const get = (expr: string) => vm.runInContext(expr, ctx);
  /** A value from the script as an object of this realm (arrays of the vm have another prototype). */
  const plain = (expr: string) => JSON.parse(JSON.stringify(get(expr)));
  const post = (body: string) => JSON.parse(get("(function(b){ return doPost({ postData: { contents: b } }).content; })")(body));
  const doGet = (params: Record<string, string>) => JSON.parse(get("(function(p){ return doGet({ parameter: p }).content; })")(params));
  return { sheets, props, logs, copies, get, plain, post, doGet, ss };
}
