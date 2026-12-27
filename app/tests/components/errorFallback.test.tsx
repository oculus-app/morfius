import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Fallback } from "@/components/ErrorBoundary";
import { clientMarkup } from "./clientMarkup";

const dom = clientMarkup();
beforeAll(() => {
  dom.install();
});
afterAll(() => dom.restore());

describe("the crash page", () => {
  test("folds the error under Details and keeps a way out", async () => {
    const html = await dom.render(<Fallback error={new Error("boom")} actions={<button>Go home</button>} />);
    expect(html).toContain("This page stopped working.");
    expect(html).toContain("Go home");
    expect(html).toContain("Details");
    expect(html).toContain("Copy");
    expect(html).not.toContain("boom");
  });
});
