import { expect, test } from "bun:test";
import { DEFAULT_JOB_MODELS, JOBS } from "@/lib/db/jobModels";

test("no background job defaults to Claude", () => {
  for (const job of JOBS) {
    for (const entry of DEFAULT_JOB_MODELS[job.id]) {
      expect(entry.provider).not.toBe("claude");
    }
  }
});

test("widget questions stay off until a model is picked", () => {
  expect(DEFAULT_JOB_MODELS.widgetAsk).toEqual([]);
});
