import { describe, expect, test } from "bun:test";
import { latestQuestion, noRowYet, signInCardShown, turnFailure, type HarnessItem, type HarnessRun } from "@/lib/harness";

let next = 1;
const row = (kind: HarnessItem["kind"], content: string | null = null, run_id: number | null = 1, meta: object | null = null): HarnessItem => ({
  id: next++, thread_id: 1, kind, ref_id: null, content, meta: meta && JSON.stringify(meta), created_at: "2026-01-01 00:00:00", run_id,
});
const runs = (status: HarnessRun["status"]): Record<number, HarnessRun> => ({
  1: { id: 1, status, delivery: "unknown", answer_item_id: null, started_ms: 0, ended_ms: 1 },
});

describe("noRowYet", () => {
  test("only a question, with what can land beside it", () => {
    expect(noRowYet([row("user", "q")])).toBe(true);
    expect(noRowYet([row("user", "q"), row("steer", "and")])).toBe(true);
    expect(noRowYet([row("continuation", "c")])).toBe(true);
  });
  test("a step, a reply or an error ends the wait; an unloaded thread never waits", () => {
    for (const kind of ["tool", "assistant", "thinking", "request", "error"] as const) {
      expect(noRowYet([row("user", "q"), row(kind, "x")])).toBe(false);
    }
    expect(noRowYet([])).toBe(false);
  });
});

describe("turnFailure", () => {
  test("cut off only where a failed run had said something", () => {
    const q = row("user", "q");
    const error = row("error", "stream closed");
    const said = turnFailure([q, row("assistant", "The median"), error], runs("failed"), error.id);
    expect(said).toEqual({ title: "The answer was cut off", question: q });
    expect(turnFailure([q, error], runs("failed"), error.id).title).toBe("No answer came back");
  });
  test("a reply that only repeats the error is not an answer", () => {
    const q = row("user", "q");
    const error = row("error", "boom");
    expect(turnFailure([q, row("assistant", "boom"), error], runs("failed"), error.id).title).toBe("No answer came back");
  });
  test("a run that went on claims nothing and offers no retry", () => {
    const error = row("error", "a side failure");
    const items = [row("user", "q"), error];
    for (const status of ["completed", "running", "interrupted"] as const) {
      expect(turnFailure(items, runs(status), error.id)).toEqual({ title: "Something went wrong", question: null });
    }
  });
  test("Try again is the latest turn's alone, and never a continuation's", () => {
    const error = row("error", "boom");
    expect(turnFailure([row("user", "q"), error, row("user", "later", 2)], runs("failed"), error.id).question).toBeNull();
    const second = row("error", "again");
    expect(turnFailure([row("user", "q"), error, second], runs("failed"), error.id).question).toBeNull();
    expect(turnFailure([row("continuation", "c"), error], runs("failed"), error.id).question).toBeNull();
  });
});

describe("latestQuestion and signInCardShown", () => {
  test("the latest turn's question and card", () => {
    const q = row("user", "q");
    const out = row("error", "not logged in", 1, { auth: "claude" });
    expect(latestQuestion([q, out])).toBe(q);
    expect(latestQuestion([q, row("continuation", "c")])).toBeNull();
    expect(signInCardShown([q, out], "claude")).toBe(true);
    expect(signInCardShown([q, out], "codex")).toBe(false);
    expect(signInCardShown([q, out, row("user", "next", 2)], "claude")).toBe(false);
  });
});
