import { beforeEach, describe, expect, test } from "bun:test";
import { parseStateOf } from "@/lib/pipeline/parseState";
import { useParseStore, type ParseJob } from "@/stores/sync/parseStore";

const failed = (relative_path: string, patch: Partial<ParseJob>): ParseJob => ({
  relative_path,
  subject_id: 1,
  status: "error",
  error: "failed",
  ...patch,
});

beforeEach(() => {
  useParseStore.setState({ statuses: {}, jobs: {}, failures: {}, latch: null });
});

describe("tokenSaved", () => {
  test("frees only the files a missing or rejected token failed, and lifts the latch", () => {
    const { update } = useParseStore.getState();
    update(failed("a.pdf", { kind: "missing_credentials", retryable: false, latching: true }));
    update(failed("b.pdf", { kind: "document", retryable: false, latching: false }));
    update(failed("c.pdf", { kind: "rejected_credentials", retryable: false, latching: true }));
    update(failed("d.pdf", { kind: "offline", retryable: true, latching: false }));
    expect(useParseStore.getState().latch).not.toBeNull();

    useParseStore.getState().tokenSaved();

    const { failures, latch, statuses } = useParseStore.getState();
    expect(latch).toBeNull();
    expect(Object.keys(failures).sort()).toEqual(["b.pdf", "d.pdf"]);
    // The status stays "error" until the sweep re-kicks the file.
    expect(statuses["a.pdf"]).toBe("error");
  });

  test("with nothing failed, only the latch moves", () => {
    useParseStore.setState({ latch: { message: "x", kind: "quota_exhausted", at: 1 } });
    useParseStore.getState().tokenSaved();
    expect(useParseStore.getState().latch).toBeNull();
    expect(useParseStore.getState().failures).toEqual({});
  });
});

describe("parserChosen", () => {
  test("frees the files only having no parser failed, points at Settings, and lifts the latch", () => {
    const { update } = useParseStore.getState();
    update(failed("a.pdf", { kind: "no_engine_chosen", retryable: false, latching: true }));
    update(failed("b.pdf", { kind: "missing_credentials", retryable: false, latching: true }));
    update(failed("c.pdf", { kind: "document", retryable: false, latching: false }));

    const held = parseStateOf("error", useParseStore.getState().failures["a.pdf"], null);
    expect(held).toMatchObject({ kind: "blocked", tone: "hold", fixInSettings: true });
    expect(held.summary).toBe("No parser chosen. Nothing is uploaded.");

    useParseStore.getState().parserChosen();

    const { failures, latch } = useParseStore.getState();
    expect(latch).toBeNull();
    // A missing token is a different cause: choosing cloud doesn't fix it.
    expect(Object.keys(failures).sort()).toEqual(["b.pdf", "c.pdf"]);
  });
});

describe("libreOfficeArrived", () => {
  test("frees only the files LibreOffice's absence failed, and reads as waiting for it", () => {
    const { update } = useParseStore.getState();
    update(failed("a.docx", { kind: "no_libreoffice", retryable: false, latching: false }));
    update(failed("b.pdf", { kind: "document", retryable: false, latching: false }));
    const waiting = parseStateOf("error", useParseStore.getState().failures["a.docx"], null);
    expect(waiting).toMatchObject({ title: "Not ready for chat · needs LibreOffice", tone: "hold", fixInSettings: true });
    expect(waiting.summary).toBe("Needs LibreOffice to become a PDF.");

    useParseStore.getState().libreOfficeArrived();

    expect(Object.keys(useParseStore.getState().failures)).toEqual(["b.pdf"]);
    expect(useParseStore.getState().statuses["a.docx"]).toBe("error");
  });
});
