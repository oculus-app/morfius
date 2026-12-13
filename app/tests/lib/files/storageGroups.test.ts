import { describe, expect, test } from "bun:test";
import { storageOwner, storageType } from "@/lib/files/storageGroups";

describe("Settings → Storage groups", () => {
  test("the database is the state folder's, with the files SQLite keeps beside it", () => {
    for (const path of [".morfius/morfius.db", ".morfius/morfius.db-wal", ".morfius/morfius.db-shm"]) {
      expect(storageType(path)).toBe("Database");
    }
    expect(storageType("courses/X/morfius.db")).toBe("Other");
    expect(storageType("courses/X/notes/morfius.db.md")).toBe("Markdown");
  });

  test("the app's own files take their type from their extension", () => {
    expect(storageType(".morfius/studio/videos/minimax/out.mp4")).toBe("Videos");
    expect(storageType(".morfius/agents/outputs/plot.PNG")).toBe("Images");
    expect(storageType(".morfius/agents/attachments/20261120-063301-0a1b2c3d.pdf")).toBe("PDFs");
    expect(storageType(".morfius/agents/memories/MEMORY.md")).toBe("Markdown");
    expect(storageType(".morfius/whiteboard-pages/7/page-004.png")).toBe("Images");
    expect(storageType(".morfius/models/whisper/ggml-large-v3-turbo.bin")).toBe("Other");
    expect(storageType(".morfius/voyage-usage.json")).toBe("Other");
    expect(storageType("courses/X/Course/Files/week 1.pdf")).toBe("PDFs");
  });

  test("a file is its subject's by folder, and everything in .morfius/ is the app's", () => {
    const subjects = new Map([["COMP30024_2026_SM2", "COMP30024"]]);
    const lectures = new Map([["L1", "COMP30024"]]);
    const owner = (path: string) => storageOwner(path, subjects, lectures);
    expect(owner("courses/COMP30024_2026_SM2/Course/Files/a.pdf")).toBe("COMP30024");
    expect(owner("courses/COMP30024_2026_SM2/.morfius/derived/Course/Files/a.pages.json")).toBe("COMP30024");
    for (const path of [
      ".morfius/morfius.db",
      ".morfius/models/whisper/ggml-large-v3-turbo.bin",
      ".morfius/agents/outputs/plot.png",
      ".morfius/studio/videos/minimax/out.mp4",
      ".morfius/whiteboard-pages/7/page-004.png",
      ".keyd.sock",
    ]) {
      expect(owner(path)).toBe("App data");
    }
    expect(owner("lectures/L1/source1.mp4")).toBe("COMP30024");
    expect(owner("lectures/L2/source1.mp4")).toBe("Lectures");
  });
});
