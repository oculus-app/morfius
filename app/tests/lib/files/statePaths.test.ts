import { describe, expect, test } from "bun:test";
import {
  AGENTS_DIR,
  ATTACHMENTS_DIR,
  DB_PATH,
  MEMORIES_DIR,
  NOTEBOOK_PAGES_DIR,
  OUTPUTS_DIR,
  STUDIO_DIR,
  inAgentsDir,
  inNotebookPagesDir,
  stateRel,
} from "@/lib/files/statePaths";

describe("the app's own folders", () => {
  test("sit in .morfius/ at the top of the data dir", () => {
    expect([DB_PATH, AGENTS_DIR, ATTACHMENTS_DIR, OUTPUTS_DIR, MEMORIES_DIR, STUDIO_DIR, NOTEBOOK_PAGES_DIR]).toEqual([
      ".morfius/morfius.db",
      ".morfius/agents",
      ".morfius/agents/attachments",
      ".morfius/agents/outputs",
      ".morfius/agents/memories",
      ".morfius/studio",
      ".morfius/whiteboard-pages",
    ]);
  });

  test("a folder an older row names at the top is the one in .morfius/", () => {
    expect(stateRel("agents/outputs/a.md")).toBe(".morfius/agents/outputs/a.md");
    expect(stateRel("agents")).toBe(".morfius/agents");
    expect(stateRel("studio/videos/minimax/script.md")).toBe(".morfius/studio/videos/minimax/script.md");
    expect(stateRel("whiteboard-pages/7/page-004.png")).toBe(".morfius/whiteboard-pages/7/page-004.png");
    expect(stateRel("canvas-pages/7/page-004.png")).toBe(".morfius/whiteboard-pages/7/page-004.png");
  });

  test("a path already there, a course and a look-alike name stay as written", () => {
    for (const path of [
      ".morfius/agents/outputs/a.md",
      ".morfius/whiteboard-pages/7/page-004.png",
      "courses/X/Course/Files/a.pdf",
      "courses/X/agents/a.md",
      "agents-old/a.md",
      "studios/a.md",
      "",
    ]) {
      expect(stateRel(path)).toBe(path);
    }
  });

  test("the folder tests read a path as it is on disk", () => {
    expect(inAgentsDir(".morfius/agents/outputs/a.png")).toBe(true);
    expect(inAgentsDir("agents/outputs/a.png")).toBe(false);
    expect(inAgentsDir("courses/X/.morfius/agents/a.md")).toBe(false);
    expect(inNotebookPagesDir(".morfius/whiteboard-pages/7/page-004.png")).toBe(true);
    expect(inNotebookPagesDir(".morfius/agents/whiteboard-pages/a.png")).toBe(false);
  });
});
