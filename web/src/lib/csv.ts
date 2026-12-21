// CSV for Excel (Stage 14; F26, F33). Pure.
//   * A cell that starts with = + - @ (or a tab / carriage return) would run as
//     a formula when the file is opened in Excel or LibreOffice ("CSV
//     injection"): a customer name like =HYPERLINK(...) must stay text. Such
//     text gets a leading apostrophe, as OWASP advises. Numbers stay numbers.
//   * Cells with a comma, quote or line break are quoted; quotes are doubled.
//   * UTF-8 with a BOM and CRLF lines, so Excel shows Cyrillic and Uzbek right.

export type CsvValue = string | number | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(v: CsvValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = v;
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: readonly (readonly CsvValue[])[]): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A safe file name part: letters, digits and dashes only. */
export const fileSlug = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "store";
