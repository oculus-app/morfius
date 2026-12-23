import { expect, test } from "bun:test";
import { downloadPercent, releaseDate } from "@/lib/updates/format";

test("a download's percent is whole, capped, and unknown without a size", () => {
  expect(downloadPercent(0, 200)).toBe(0);
  expect(downloadPercent(99, 200)).toBe(49);
  expect(downloadPercent(250, 200)).toBe(100);
  expect(downloadPercent(10, null)).toBeNull();
  expect(downloadPercent(10, 0)).toBeNull();
});

test("a release date reads as a day, and a missing or broken one as nothing", () => {
  expect(releaseDate("2026-03-12T10:00:00.000Z", "en-AU")).toMatch(/12 Mar 2026|12 March 2026/);
  expect(releaseDate(null)).toBeNull();
  expect(releaseDate("not a date")).toBeNull();
});
