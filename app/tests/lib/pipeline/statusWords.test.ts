import { describe, expect, test } from "bun:test";
import { captionOf, toneOf } from "@/components/sync/pipeline/captions";
import { parseStateOf } from "@/lib/pipeline/parseState";
import { statusOf, type PipelineItem } from "@/stores/sync/pipelineStore";

const item = (over: Partial<PipelineItem>): PipelineItem => ({
  relativePath: "a.pdf",
  filename: "a.pdf",
  subjectId: 1,
  code: "X",
  download: "done",
  parse: "pending",
  embed: "pending",
  pagesDone: 0,
  totalPages: 0,
  embedPagesDone: 0,
  embedTotalPages: 0,
  paused: false,
  startedAt: 0,
  updatedAt: 0,
  ...over,
});

describe("status words", () => {
  test("the reader, folder list and sync list agree", () => {
    const pairs = [
      [parseStateOf("quality", undefined, null), item({ parse: "done", embed: "done" })],
      [parseStateOf(undefined, undefined, null), item({})],
      [parseStateOf("skipped", undefined, null), item({ parse: "skipped" })],
    ] as const;
    for (const [state, row] of pairs) expect(statusOf(row, true).label).toBe(state.label);
  });

  test("a waiting file says why it waits", () => {
    expect(statusOf(item({ paused: true }), true).label).toBe("Not ready for chat · paused");
    expect(statusOf(item({ parse: "done", paused: true }), true).label).toBe("Ready for chat · embed paused");
  });

  test("a file that would not read is a warning, with the reason", () => {
    const row = item({ parse: "error", errorKind: "document" });
    const s = statusOf(row, true);
    expect(captionOf(row, s)).toBe("Couldn't read this file · MinerU couldn't read this PDF");
    expect(toneOf(row, s)).toBe("warning");
    expect(parseStateOf("error", undefined, null).label).toBe("Couldn't read this file");
  });
});
