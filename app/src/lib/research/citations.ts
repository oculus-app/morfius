import type { SourceRow } from "./ledger";

/**
 * Citations in a topic's writing (`review.md`, `Drafts/*.md`) in pandoc's
 * syntax: `[@key, p. 4]`, `[see @a; @b, pp. 3-5]`, `[-@key]` or a narrative
 * `@key`, so a draft converts with `pandoc --citeproc --bibliography
 * references.bib`. The check holds every cited key against the sources
 * table, the reading notes and `references.bib`, as a supervisor would before
 * a hand-in.
 */

export interface Citation {
  key: string;
  /** What follows the key in its item, e.g. `p. 4`; empty when none. */
  locator: string;
  /** 1-based. */
  line: number;
}

/** Pandoc's key: a letter, digit or `_`, then word characters and internal
 *  punctuation. Punctuation at the end ends the sentence, not the key. */
const KEY = String.raw`[A-Za-z0-9_][\w:.#$%&+?<>~/-]*`;
const trimKey = (raw: string) => raw.replace(/[:.#$%&+?<>~/-]+$/, "");

/** Text with code, comments, links and URLs blanked, line breaks kept, so a
 *  key in an example or an `@handle` in a link is not a citation and line
 *  numbers still count true. */
function prose(text: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, blank)
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/`[^`\n]*`/g, blank)
    .replace(/\[[^[\]\n]*\]\([^)\n]*\)/g, blank)
    .replace(/<[^>\s]+>|\bhttps?:\/\/\S+/g, blank);
}

function lineFinder(text: string): (index: number) => number {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  return (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/** An item of a bracketed group: `@` after its start, a space or `-`, never
 *  inside a word (an email address). */
const ITEM = new RegExp(String.raw`(?:^|[\s\-])@(${KEY})`);
/** A narrative citation in running text. Not after a word character, `/`
 *  (a URL's `@handle`), `\` or another `@`. */
const NARRATIVE = new RegExp(String.raw`(^|[^\w@/\\.])@(${KEY})`, "g");
/** A bracketed group: not escaped, and not a link's text (`](`). */
const GROUP = /(^|[^\\])\[([^[\]]*)\](?![([])/g;

/** Every citation in the text, in order. */
export function parseCitations(text: string): Citation[] {
  let body = prose(text);
  const lineAt = lineFinder(body);
  const found: (Citation & { at: number })[] = [];

  for (const m of body.matchAll(GROUP)) {
    const inner = m[2];
    if (!inner.includes("@")) continue;
    const open = (m.index ?? 0) + m[1].length;
    let offset = open + 1;
    for (const part of inner.split(";")) {
      const item = ITEM.exec(part);
      if (item) {
        const key = trimKey(item[1]);
        const after = part.slice((item.index ?? 0) + item[0].length - item[1].length + key.length);
        found.push({ key, locator: after.replace(/^[\s,]+/, "").trim(), line: lineAt(offset + (item.index ?? 0)), at: offset });
      }
      offset += part.length + 1;
    }
    // A group read as citations is not read again for narrative ones.
    body = body.slice(0, open) + " ".repeat(inner.length + 2) + body.slice(open + inner.length + 2);
  }

  for (const m of body.matchAll(NARRATIVE)) {
    const at = (m.index ?? 0) + m[1].length;
    found.push({ key: trimKey(m[2]), locator: "", line: lineAt(at), at });
  }

  return found.sort((a, b) => a.at - b.at).map(({ key, locator, line }) => ({ key, locator, line }));
}

/** The entry keys of a BibTeX file; `@string`, `@preamble` and `@comment`
 *  are not entries. */
export function parseBibKeys(text: string): Set<string> {
  const keys = new Set<string>();
  for (const m of text.matchAll(/@([A-Za-z]+)\s*[{(]\s*([^,\s{}()]+)\s*,/g)) {
    if (!/^(string|preamble|comment)$/i.test(m[1])) keys.add(m[2]);
  }
  return keys;
}

/** Worst first: a key no row has may be invented; one not verified may not
 *  say what the row says; then rows the student ruled out or hasn't screened;
 *  then a key pandoc can't resolve. */
export const ISSUE_KINDS = ["unknown", "unverified", "excluded", "unscreened", "nobib"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];

export interface CitationIssue {
  key: string;
  kind: IssueKind;
  lines: number[];
  /** A row key the cited one was probably meant to be. */
  suggestion: string | null;
}

const ISSUE_WORDS: Record<IssueKind, string> = {
  unknown: "isn't in the sources table",
  unverified: "isn't verified",
  excluded: "was excluded in screening",
  unscreened: "hasn't been screened",
  nobib: "has no entry in references.bib",
};

/** One problem in words: "`key` (line 4) isn't verified". */
export function describeIssue(issue: CitationIssue): string {
  const where = issue.lines.length ? ` (line${issue.lines.length > 1 ? "s" : ""} ${issue.lines.join(", ")})` : "";
  const hint = issue.suggestion ? `; maybe \`${issue.suggestion}\`` : "";
  return `\`${issue.key}\`${where} ${ISSUE_WORDS[issue.kind]}${hint}`;
}

/** The words alone, for a list already grouped by key. */
export const issueWords = (kind: IssueKind) => ISSUE_WORDS[kind];

export interface DraftCheck {
  /** Citations in the text, repeats included. */
  citations: number;
  /** Distinct keys, in the order first cited. */
  keys: string[];
  issues: CitationIssue[];
  /** Cited, included and verified, but with no reading note: worth holding
   *  the claim against the paper. */
  unread: string[];
}

export interface CitationContext {
  rows: ReadonlyMap<string, SourceRow>;
  /** Keys in `references.bib`; null when there is no file, which is not a
   *  per-citation problem. */
  bib: ReadonlySet<string> | null;
  notes: ReadonlySet<string>;
}

/** Edit distance, capped: anything past `cap` is `cap + 1`. */
function distance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    if (best > cap) return cap + 1;
    prev = row;
  }
  return prev[b.length];
}

function closest(key: string, rows: ReadonlyMap<string, SourceRow>): string | null {
  const lower = key.toLowerCase();
  let best: string | null = null;
  let bestDistance = 3;
  for (const candidate of rows.keys()) {
    const d = candidate.toLowerCase() === lower ? 0 : distance(lower, candidate.toLowerCase(), 2);
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best;
}

export function checkDraft(text: string, ctx: CitationContext): DraftCheck {
  const citations = parseCitations(text);
  const lines = new Map<string, number[]>();
  for (const c of citations) {
    const at = lines.get(c.key);
    if (at) {
      if (!at.includes(c.line)) at.push(c.line);
    } else {
      lines.set(c.key, [c.line]);
    }
  }

  const issues: CitationIssue[] = [];
  const unread: string[] = [];
  const flag = (key: string, kind: IssueKind, suggestion: string | null = null) =>
    issues.push({ key, kind, lines: lines.get(key) ?? [], suggestion });
  for (const key of lines.keys()) {
    const row = ctx.rows.get(key);
    if (!row) {
      flag(key, "unknown", closest(key, ctx.rows));
      continue;
    }
    if (!row.verified) flag(key, "unverified");
    if (row.status === "excluded") flag(key, "excluded");
    if (row.status === "candidate") flag(key, "unscreened");
    if (ctx.bib && !ctx.bib.has(key)) flag(key, "nobib");
    if (row.status === "included" && row.verified && !ctx.notes.has(key)) unread.push(key);
  }
  issues.sort((a, b) => ISSUE_KINDS.indexOf(a.kind) - ISSUE_KINDS.indexOf(b.kind));
  return { citations: citations.length, keys: [...lines.keys()], issues, unread };
}

/** Included, verified rows that no draft cites yet. */
export function uncitedSources(rows: readonly SourceRow[], checks: readonly DraftCheck[]): SourceRow[] {
  const cited = new Set(checks.flatMap((c) => c.keys));
  return rows.filter((r) => r.status === "included" && r.verified && !cited.has(r.key));
}
