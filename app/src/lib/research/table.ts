/**
 * GitHub tables in a topic's markdown files, read one tolerant way: a header
 * row, a divider, then rows until the first line that isn't one. Columns are
 * found by header name, so a reordered or extra column still reads, and a
 * write replaces one line, leaving every other byte as it was.
 */

/** A table row's cells, honouring `\|` as a literal pipe. */
export function splitCells(line: string): string[] {
  let body = line.trim();
  if (body.startsWith("|")) body = body.slice(1);
  if (body.endsWith("|") && !body.endsWith("\\|")) body = body.slice(0, -1);
  const cells: string[] = [];
  let cell = "";
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "\\" && body[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (c === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += c;
    }
  }
  cells.push(cell.trim());
  return cells;
}

export const isRow = (line: string) => line.trim().startsWith("|");
const isDivider = (line: string) => /^\s*\|?\s*:?-{2,}/.test(line);

/** A header as a lookup word: lowercase letters only. */
export const headerWord = (header: string) => header.toLowerCase().replace(/[^a-z]/g, "");

export interface TableRow {
  cells: string[];
  /** The row's line in the file, for rewriting it. */
  line: number;
}

export interface Table {
  /** Header words (`headerWord`), in column order. */
  headers: string[];
  /** The header row's line. */
  start: number;
  rows: TableRow[];
}

/** The first table starting in `[from, to)`. */
export function readTable(lines: readonly string[], from = 0, to = lines.length): Table | null {
  for (let i = from; i < to - 1; i++) {
    if (!isRow(lines[i]) || !isDivider(lines[i + 1])) continue;
    const rows: TableRow[] = [];
    for (let j = i + 2; j < to && isRow(lines[j]); j++) rows.push({ cells: splitCells(lines[j]), line: j });
    return { headers: splitCells(lines[i]).map(headerWord), start: i, rows };
  }
  return null;
}

/** The first column whose header is one of `names`, or -1. */
export const columnOf = (table: Table, ...names: string[]) => table.headers.findIndex((h) => names.includes(h));

/** A cell by column index, empty when the row is short or the column absent. */
export const cellAt = (row: TableRow, index: number) => (index >= 0 ? row.cells[index] ?? "" : "");

/** Cells written back as one row, pipes escaped. */
export const rowLine = (cells: readonly string[]) => `| ${cells.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`;
