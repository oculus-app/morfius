/**
 * `sources.md`: one GitHub table, a row per paper the topic has considered,
 * written by the agent (`morfius-research`'s `reference.md` holds the shape)
 * and by the student through the page's Status menu. Parsing is tolerant —
 * columns are found by header name, so a reordered or extra column reads —
 * and a Status change rewrites only that row's cell, leaving every other
 * byte of the file as it was.
 */

import { cellAt, columnOf, isRow, readTable, rowLine, splitCells } from "./table";

export const SOURCE_STATUSES = ["candidate", "included", "excluded"] as const;
export type SourceStatus = (typeof SOURCE_STATUSES)[number];

export interface SourceRow {
  key: string;
  title: string;
  authors: string;
  year: string;
  venue: string;
  link: string;
  /** An unknown word reads as `candidate`. */
  status: SourceStatus;
  foundVia: string;
  verified: boolean;
  note: string;
  /** The row's line in the file, for rewriting its Status. */
  line: number;
}

export interface Ledger {
  rows: SourceRow[];
  /** The file had a table we could not find a Key or Title column in. */
  malformed: boolean;
}

/** The heading and empty table a new topic starts with. */
export const EMPTY_LEDGER = `# Sources

| Key | Title | Authors | Year | Venue | Link | Status | Found via | Verified | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
`;

function asStatus(raw: string): SourceStatus {
  const word = raw.toLowerCase().trim();
  return (SOURCE_STATUSES as readonly string[]).includes(word) ? (word as SourceStatus) : "candidate";
}

/** The first table in the file. */
export function parseLedger(text: string): Ledger {
  const lines = text.split("\n");
  const table = readTable(lines);
  if (!table) return { rows: [], malformed: lines.some(isRow) };
  const col = (...names: string[]) => columnOf(table, ...names);
  const at = {
    key: col("key", "id", "citekey"),
    title: col("title"),
    authors: col("authors", "author"),
    year: col("year"),
    venue: col("venue", "journal"),
    link: col("link", "url", "doi"),
    status: col("status"),
    foundVia: col("foundvia", "via", "source"),
    verified: col("verified"),
    note: col("note", "notes"),
  };
  if (at.key < 0 || at.title < 0) return { rows: [], malformed: true };

  const rows: SourceRow[] = [];
  for (const row of table.rows) {
    const cell = (index: number) => cellAt(row, index);
    const key = cell(at.key);
    if (!key) continue;
    rows.push({
      key,
      title: cell(at.title),
      authors: cell(at.authors),
      year: cell(at.year),
      venue: cell(at.venue),
      link: cell(at.link),
      status: asStatus(cell(at.status)),
      foundVia: cell(at.foundVia),
      verified: /^(yes|y|true|✓)$/i.test(cell(at.verified)),
      note: cell(at.note),
      line: row.line,
    });
  }
  return { rows, malformed: false };
}

/** The file with one row's Status cell replaced; null when the row is no
 *  longer where it was read (the agent rewrote the file meanwhile). */
export function withStatus(text: string, row: SourceRow, status: SourceStatus): string | null {
  const lines = text.split("\n");
  const fresh = parseLedger(text).rows.find((r) => r.line === row.line);
  const table = readTable(lines);
  if (!fresh || fresh.key !== row.key || !table) return null;
  const statusAt = columnOf(table, "status");
  if (statusAt < 0) return null;
  const cells = splitCells(lines[row.line]);
  while (cells.length <= statusAt) cells.push("");
  cells[statusAt] = status;
  lines[row.line] = rowLine(cells);
  return lines.join("\n");
}

export interface LedgerCounts {
  total: number;
  candidate: number;
  included: number;
  excluded: number;
  verified: number;
}

export function countLedger(rows: readonly SourceRow[]): LedgerCounts {
  const counts: LedgerCounts = { total: rows.length, candidate: 0, included: 0, excluded: 0, verified: 0 };
  for (const r of rows) {
    counts[r.status]++;
    if (r.verified) counts.verified++;
  }
  return counts;
}

/** A row's link as an absolute web address, or null when it is not one. */
export function webLink(link: string): string | null {
  const raw = link.trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^10\.\d{4,}\//.test(raw)) return `https://doi.org/${raw}`;
  return null;
}
