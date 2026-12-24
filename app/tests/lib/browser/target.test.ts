import { describe, expect, test } from "bun:test";
import { externalTarget, systemTarget } from "@/lib/browser/target";

const RELEASE = "tauri://localhost/";
const DEV = "http://localhost:1420/";

// Spellings a prefix test on the raw attribute misses and WebKit resolves to
// a remote page.
const SLIPS: [string, string][] = [
  ["https:evil.example/p", "https://evil.example/p"],
  [" https://evil.example/", "https://evil.example/"],
  ["\nhttps://evil.example/", "https://evil.example/"],
  ["\thttps://evil.example/", "https://evil.example/"],
  ["ht\ttps://evil.example/", "https://evil.example/"],
  ["https:\\\\evil.example/", "https://evil.example/"],
  ["https:/evil.example/", "https://evil.example/"],
  ["HTTPS:evil.example", "https://evil.example/"],
];

describe("externalTarget", () => {
  test.each(SLIPS)("%j leaves the app in a release build", (href, want) => {
    expect(externalTarget(href, RELEASE)).toBe(want);
  });

  test.each(SLIPS)("%j leaves the app under the dev server", (href, want) => {
    expect(externalTarget(href, DEV)).toBe(want);
  });

  test("a same-scheme link with no slashes is relative to the page", () => {
    expect(externalTarget("http:127.0.0.1:8000/", RELEASE)).toBe("http://127.0.0.1:8000/");
    expect(externalTarget("http:127.0.0.1:8000/", DEV)).toBeNull();
  });

  test("a scheme-relative link has no web scheme to inherit in a release build", () => {
    expect(externalTarget("//evil.example/x", RELEASE)).toBeNull();
    expect(externalTarget("//evil.example/x", DEV)).toBe("http://evil.example/x");
  });

  test("plain web links resolve unchanged", () => {
    expect(externalTarget("https://canvas.example/courses/1", RELEASE)).toBe(
      "https://canvas.example/courses/1",
    );
    expect(externalTarget("http://example.com", RELEASE)).toBe("http://example.com/");
  });

  test("links inside the app are left to the router", () => {
    for (const href of ["/subject/1", "#top", "?q=1", "files/a.pdf", ""]) {
      expect(externalTarget(href, RELEASE)).toBeNull();
    }
    expect(externalTarget("/subject/1", DEV)).toBeNull();
    expect(externalTarget("http:subject/1", DEV)).toBeNull();
    expect(externalTarget("http://localhost:1420/x", DEV)).toBeNull();
  });

  test("other schemes are not web links", () => {
    for (const href of ["mailto:a@b.example", "tel:123", "javascript:alert(1)", "file:///etc/passwd"]) {
      expect(externalTarget(href, RELEASE)).toBeNull();
    }
  });

  test("an address that does not parse is not a web link", () => {
    expect(externalTarget("http://", RELEASE)).toBeNull();
    expect(externalTarget("https://[::1", RELEASE)).toBeNull();
    expect(externalTarget(null, RELEASE)).toBeNull();
    expect(externalTarget(undefined, RELEASE)).toBeNull();
  });
});

describe("systemTarget", () => {
  test("an email or phone link goes to the system", () => {
    expect(systemTarget("mailto:tutor@uni.example?subject=Lab 3")).toBe("mailto:tutor@uni.example?subject=Lab%203");
    expect(systemTarget(" MAILTO:tutor@uni.example")).toBe("mailto:tutor@uni.example");
    expect(systemTarget("tel:+61390000000")).toBe("tel:+61390000000");
  });

  test("nothing else does", () => {
    for (const href of ["https://evil.example/", "file:///etc/passwd", "javascript:alert(1)", "zoommtg://x", "/subject/1", "#top", "", null, undefined]) {
      expect(systemTarget(href)).toBeNull();
    }
  });
});
