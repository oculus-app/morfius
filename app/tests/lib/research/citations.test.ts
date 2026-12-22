import { describe, expect, test } from "bun:test";
import {
  checkDraft,
  describeIssue,
  parseBibKeys,
  parseCitations,
  uncitedSources,
  type CitationContext,
} from "@/lib/research/citations";
import { parseLedger } from "@/lib/research/ledger";

const keys = (text: string) => parseCitations(text).map((c) => c.key);

describe("parseCitations", () => {
  test("reads a bracketed citation and its locator", () => {
    expect(parseCitations("As shown [@smith2021graph, p. 4].")).toEqual([
      { key: "smith2021graph", locator: "p. 4", line: 1 },
    ]);
  });

  test("reads every item of a group, with prefixes and suppressed authors", () => {
    const found = parseCitations("Both agree [see @a2020x; -@b2021y, pp. 3-5].");
    expect(found.map((c) => [c.key, c.locator])).toEqual([
      ["a2020x", ""],
      ["b2021y", "pp. 3-5"],
    ]);
  });

  test("reads narrative citations and leaves sentence punctuation off the key", () => {
    expect(keys("@lee2023judge shows it, as in @smith2021graph.")).toEqual(["lee2023judge", "smith2021graph"]);
  });

  test("counts lines from 1", () => {
    expect(parseCitations("Intro.\n\nA claim [@a2020x].\nMore @b2021y").map((c) => c.line)).toEqual([3, 4]);
  });

  test("ignores email addresses, code, comments and links", () => {
    const text = [
      "Write to a@b.com about it.",
      "`[@fake2020x]` in code, and a decorator:",
      "```py",
      "@dataclass",
      "```",
      "<!-- [@hidden2020x] -->",
      "[@handle](https://example.com/@handle) and https://medium.com/@writer",
    ].join("\n");
    expect(keys(text)).toEqual([]);
  });

  test("an escaped bracket is literal, as pandoc reads it", () => {
    expect(keys(String.raw`\[@x2020y\]`)).toEqual(["x2020y"]);
  });
});

describe("parseBibKeys", () => {
  test("reads entry keys and skips strings, preambles and comments", () => {
    const bib = `@string{acl = "ACL"}
@inproceedings{smith2021graph,
  title = {Graph things},
}
@article{ DBLP:journals/corr/abs-2005-11401 ,
  title = {RAG}
}
@comment{not an entry}`;
    expect([...parseBibKeys(bib)]).toEqual(["smith2021graph", "DBLP:journals/corr/abs-2005-11401"]);
  });
});

const LEDGER = parseLedger(`| Key | Title | Status | Verified |
| --- | --- | --- | --- |
| good2020read | Good | included | yes |
| fresh2021cand | Fresh | candidate | no |
| gone2019excl | Gone | excluded | yes |
| plain2022incl | Plain | included | yes |
`);

const context = (bib: string[] | null, notes: string[] = ["good2020read"]): CitationContext => ({
  rows: new Map(LEDGER.rows.map((r) => [r.key, r])),
  bib: bib ? new Set(bib) : null,
  notes: new Set(notes),
});

describe("checkDraft", () => {
  test("a verified, included, noted and bibbed citation has no issue", () => {
    const check = checkDraft("Fine [@good2020read, p. 2]. Again @good2020read.", context(["good2020read"]));
    expect(check).toEqual({ citations: 2, keys: ["good2020read"], issues: [], unread: [] });
  });

  test("lists problems worst first, with lines and a likely key", () => {
    const text = "One [@fresh2021cand].\nTwo [@gone2019excl].\nThree [@good2020raed].";
    const check = checkDraft(text, context(["good2020read", "gone2019excl"]));
    expect(check.issues.map((i) => [i.key, i.kind, i.lines])).toEqual([
      ["good2020raed", "unknown", [3]],
      ["fresh2021cand", "unverified", [1]],
      ["gone2019excl", "excluded", [2]],
      ["fresh2021cand", "unscreened", [1]],
      ["fresh2021cand", "nobib", [1]],
    ]);
    expect(check.issues[0].suggestion).toBe("good2020read");
  });

  test("no references.bib is not a problem per citation", () => {
    expect(checkDraft("[@good2020read]", context(null)).issues).toEqual([]);
  });

  test("an included source cited with no reading note is flagged as unread", () => {
    expect(checkDraft("[@plain2022incl]", context(null)).unread).toEqual(["plain2022incl"]);
  });

  test("describes a problem in words", () => {
    const [issue] = checkDraft("x\n[@good2020raed] and [@good2020raed]", context(null)).issues;
    expect(describeIssue(issue)).toBe("`good2020raed` (line 2) isn't in the sources table; maybe `good2020read`");
  });
});

test("uncitedSources lists included, verified rows no draft cites", () => {
  const checks = [checkDraft("[@good2020read]", context(null))];
  expect(uncitedSources(LEDGER.rows, checks).map((r) => r.key)).toEqual(["plain2022incl"]);
});
