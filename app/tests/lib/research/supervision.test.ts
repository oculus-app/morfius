import { describe, expect, test } from "bun:test";
import {
  daysBetween,
  endOfDay,
  nextMilestone,
  parseSupervision,
  relativeDays,
  withActionDone,
} from "@/lib/research/supervision";

const NOTEBOOK = `# Supervision

## Focus

Get the evaluation sound before running the ablation.

## Milestones

| Due | Milestone | Status |
| --- | --- | --- |
| 2027-02-28 | Final report | open |
| 2027-01-15 | Ablation on dev | open |
| 2026-12-01 | Pilot | done |

## Actions

- [ ] Label the 50 calibration pairs — due 2027-01-08
- [x] Read the pooling papers (due 2026-12-20)
- [ ] Ask about compute due: 2027-01-02
- [ ] Tidy the spec

## Risks

| Risk | Severity | Mitigation | Status |
| --- | --- | --- | --- |
| Dev too small | High | Pool the types | open |
| Pool bias | serious | Judge the gaps | Mitigated |

## Decisions

| Date | Decision | Why | Evidence |
| --- | --- | --- | --- |
| 2026-12-18 | Keep test sealed | Pre-registered | Project/spec.md |

## Check-ins

### 2026-12-11

- First week: set up the split.

### 2026-12-18 — second

Labels are the bottleneck; agreed to label first.
`;

describe("parseSupervision", () => {
  const s = parseSupervision(NOTEBOOK);

  test("reads the focus paragraph", () => {
    expect(s.focus).toBe("Get the evaluation sound before running the ablation.");
  });

  test("reads actions with their due dates in any of the written forms", () => {
    expect(s.actions.map((a) => [a.text, a.done, a.due])).toEqual([
      ["Label the 50 calibration pairs", false, "2027-01-08"],
      ["Read the pooling papers", true, "2026-12-20"],
      ["Ask about compute", false, "2027-01-02"],
      ["Tidy the spec", false, null],
    ]);
  });

  test("reads milestones, risks and decisions by header, unknown words falling back", () => {
    expect(s.milestones.map((m) => [m.due, m.title, m.status])).toEqual([
      ["2027-02-28", "Final report", "open"],
      ["2027-01-15", "Ablation on dev", "open"],
      ["2026-12-01", "Pilot", "done"],
    ]);
    expect(s.risks.map((r) => [r.risk, r.severity, r.status])).toEqual([
      ["Dev too small", "high", "open"],
      ["Pool bias", "medium", "mitigated"],
    ]);
    expect(s.decisions).toEqual([{ date: "2026-12-18", decision: "Keep test sealed", why: "Pre-registered", evidence: "Project/spec.md" }]);
  });

  test("lists check-ins newest first with their first line", () => {
    expect(s.checkIns).toEqual([
      { date: "2026-12-18", summary: "Labels are the bottleneck; agreed to label first." },
      { date: "2026-12-11", summary: "First week: set up the split." },
    ]);
  });

  test("an empty file reads as nothing set", () => {
    expect(parseSupervision("")).toEqual({ focus: "", milestones: [], actions: [], risks: [], decisions: [], checkIns: [] });
  });
});

describe("withActionDone", () => {
  const [first] = parseSupervision(NOTEBOOK).actions;

  test("ticks that action's box and leaves every other line", () => {
    const next = withActionDone(NOTEBOOK, first, true);
    expect(next).not.toBeNull();
    const before = NOTEBOOK.split("\n");
    const after = next!.split("\n");
    const changed = after.map((l, i) => (l === before[i] ? null : i)).filter((i) => i != null);
    expect(changed).toEqual([first.line]);
    expect(after[first.line]).toBe("- [x] Label the 50 calibration pairs — due 2027-01-08");
  });

  test("refuses when the action is no longer on its line", () => {
    const moved = NOTEBOOK.replace("## Actions\n", "## Actions\n\n- [ ] A new first action\n");
    expect(withActionDone(moved, first, true)).toBeNull();
  });
});

describe("dates", () => {
  test("daysBetween counts whole days and rejects non-dates", () => {
    expect(daysBetween("2026-12-18", "2027-01-08")).toBe(21);
    expect(daysBetween("2026-12-18", "2026-12-11")).toBe(-7);
    expect(daysBetween("soon", "2026-12-11")).toBeNull();
  });

  test("the next milestone is the soonest open one, overdue included", () => {
    const { milestones } = parseSupervision(NOTEBOOK);
    expect(nextMilestone(milestones)?.title).toBe("Ablation on dev");
  });

  test("relative days read naturally", () => {
    expect([0, 1, -1, 5, -3].map(relativeDays)).toEqual(["today", "tomorrow", "yesterday", "in 5 days", "3 days ago"]);
  });

  test("a due date turns overdue at the end of its day", () => {
    const end = new Date(endOfDay("2027-01-08")!);
    expect([end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes()]).toEqual([2027, 0, 8, 23, 59]);
  });
});
