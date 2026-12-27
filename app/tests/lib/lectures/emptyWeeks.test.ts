import { describe, expect, test } from "bun:test";
import { foldEmptyWeeks } from "@/lib/lectures/weeks";

const week = (key: number, n: number) => ({ key, lectures: Array.from({ length: n }, () => 0) });

describe("weeks without recordings", () => {
  test("a run of them folds into one entry, in place", () => {
    const out = foldEmptyWeeks([week(1, 2), week(2, 0), week(3, 0), week(4, 1)]);
    expect(out.map((e) => ("empty" in e ? e.empty.map((w) => w.key) : e.week.key))).toEqual([1, [2, 3], 4]);
  });

  test("a single one stays as it is", () => {
    const out = foldEmptyWeeks([week(1, 0), week(2, 1)]);
    expect(out.every((e) => "week" in e)).toBe(true);
  });
});
