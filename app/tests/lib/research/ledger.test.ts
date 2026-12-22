import { describe, expect, test } from "bun:test";
import { countLedger, EMPTY_LEDGER, parseLedger, webLink, withStatus } from "@/lib/research/ledger";
import { splitCells } from "@/lib/research/table";

const TABLE = `# Sources

Some prose the agent wrote.

| Key | Title | Authors | Year | Venue | Link | Status | Found via | Verified | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| vaswani2017attention | Attention Is All You Need | Vaswani et al. | 2017 | NeurIPS | https://doi.org/10.48550/arXiv.1706.03762 | included | search: transformers | yes | Introduces it |
| lewis2020rag | RAG: a \\| b | Lewis et al. | 2020 | NeurIPS | 2005.11401 | maybe | forward: vaswani2017attention | no |  |
| | missing key row | | | | | | | | |

After the table.
`;

describe("parseLedger", () => {
  test("reads rows by header, unescapes pipes and folds an unknown status to candidate", () => {
    const { rows, malformed } = parseLedger(TABLE);
    expect(malformed).toBe(false);
    expect(rows.map((r) => r.key)).toEqual(["vaswani2017attention", "lewis2020rag"]);
    expect(rows[0]).toMatchObject({ status: "included", verified: true, year: "2017", foundVia: "search: transformers" });
    expect(rows[1]).toMatchObject({ title: "RAG: a | b", status: "candidate", verified: false, note: "" });
  });

  test("columns are found by name, in any order", () => {
    const text = "| Title | Key | Status |\n| --- | --- | --- |\n| A paper | a2020 | excluded |\n";
    expect(parseLedger(text).rows[0]).toMatchObject({ key: "a2020", title: "A paper", status: "excluded" });
  });

  test("the empty ledger is a table with no rows; a table without Key is malformed", () => {
    expect(parseLedger(EMPTY_LEDGER)).toEqual({ rows: [], malformed: false });
    expect(parseLedger("| Name | Year |\n| --- | --- |\n| x | 1 |\n").malformed).toBe(true);
    expect(parseLedger("no table here").malformed).toBe(false);
  });

  test("counts", () => {
    expect(countLedger(parseLedger(TABLE).rows)).toEqual({ total: 2, candidate: 1, included: 1, excluded: 0, verified: 1 });
  });
});

describe("withStatus", () => {
  test("rewrites only that row's Status cell and keeps every other line", () => {
    const row = parseLedger(TABLE).rows[1];
    const next = withStatus(TABLE, row, "excluded")!;
    const before = TABLE.split("\n");
    const after = next.split("\n");
    expect(after).toHaveLength(before.length);
    for (let i = 0; i < before.length; i++) if (i !== row.line) expect(after[i]).toBe(before[i]);
    const reread = parseLedger(next).rows[1];
    expect(reread).toMatchObject({ key: "lewis2020rag", status: "excluded", title: "RAG: a | b" });
  });

  test("refuses when the row moved since it was read", () => {
    const row = parseLedger(TABLE).rows[1];
    const moved = TABLE.replace("Some prose the agent wrote.\n", "");
    expect(withStatus(moved, row, "included")).toBeNull();
  });
});

describe("cells and links", () => {
  test("splitCells keeps empty cells", () => {
    expect(splitCells("| a |  | c |")).toEqual(["a", "", "c"]);
  });
  test("webLink takes URLs and bare DOIs only", () => {
    expect(webLink("https://arxiv.org/abs/1")).toBe("https://arxiv.org/abs/1");
    expect(webLink("10.1145/3442188.3445922")).toBe("https://doi.org/10.1145/3442188.3445922");
    expect(webLink("2005.11401")).toBeNull();
    expect(webLink("")).toBeNull();
  });
});
