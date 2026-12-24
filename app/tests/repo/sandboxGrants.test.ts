import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// What a Claude thread's sandbox may reach is decided by the unsandboxed app
// at spawn, so it must not come from a store the agent can write: the `voice`
// row in oculus.db (docs/harness.md). These fail when it starts to.

const TAURI = join(import.meta.dir, "../../src-tauri/src");

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.rs$/.test(name)) out.push(path);
  }
  return out;
}

const text = (path: string) => readFileSync(path, "utf8");
const rel = (path: string) => relative(join(import.meta.dir, "../.."), path);

test("the sandbox's network grant is read from Settings' record, never the voice row", () => {
  const session = text(join(TAURI, "harness/providers/claude/session.rs"));
  expect(session).toContain("voice::granted_host(");
  expect(session).not.toMatch(/voice::(settings|server_host)\(/);
  const reading = files(join(TAURI, "harness"))
    .filter((path) => !path.endsWith("tests.rs"))
    .filter((path) => /voice::(settings|server_host)\(/.test(text(path)))
    .map(rel);
  expect(reading).toEqual([]);
});

test("only the Settings command and the launch's carry-over write the grant", () => {
  const writers = files(TAURI)
    .filter((path) => !path.includes("/studio/voice/"))
    .filter((path) => /set_granted_host\(|adopt_granted_host\(/.test(text(path)))
    .map(rel)
    .sort();
  expect(writers).toEqual(["src-tauri/src/lib.rs", "src-tauri/src/studio/commands/voice.rs"]);
});
