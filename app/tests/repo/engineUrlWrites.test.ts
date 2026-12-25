import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// An engine address decides where the MinerU token, the Voyage key and the
// student's files go, so only Settings may change one (docs/harness.md). These
// fail when a path an agent can reach starts writing one: the `oculus` CLI, the
// harness that builds each agent's rules, or the keyd op's role check.

const TAURI = join(import.meta.dir, "../../src-tauri/src");
const KEYD = join(import.meta.dir, "../../keyd/core/src");
const SRC = join(import.meta.dir, "../../src");

function files(dir: string, ext: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, ext, out);
    else if (ext.test(name)) out.push(path);
  }
  return out;
}

const text = (path: string) => readFileSync(path, "utf8");
const rel = (path: string) => relative(join(import.meta.dir, "../.."), path);

test("the CLI and the harness never write or read an engine address's record", () => {
  const touching = [...files(join(TAURI, "bin"), /\.rs$/), ...files(join(TAURI, "harness"), /\.rs$/)]
    .filter((path) => /engine_url|engineUrl/.test(text(path)))
    .map(rel);
  expect(touching).toEqual([]);
});

test("only the Settings commands and the launch's one-time carry-over save a choice", () => {
  const callers = files(TAURI, /\.rs$/)
    .filter((path) => !path.includes("/providers/engine_url/"))
    .filter((path) => /engine_url::(confirm|save)\b/.test(text(path)))
    .map(rel)
    .sort();
  expect(callers).toEqual([
    "src-tauri/src/embed/commands.rs",
    "src-tauri/src/parse/commands.rs",
    "src-tauri/src/parse/config.rs",
  ]);

  // The keyd client's setter is called from one place: the save behind them.
  const setters = files(TAURI, /\.rs$/)
    .filter((path) => /\.engine_url_set\(/.test(text(path)))
    .map(rel);
  expect(setters).toEqual(["src-tauri/src/providers/engine_url/mod.rs"]);
});

test("keyd serves the setter to the app alone", () => {
  const ops = text(join(KEYD, "ops.rs"));
  expect(ops).toMatch(/"session_get" \| "webcrypto_key" \| "engine_url_set" => \(role == Role::App/);
});

test("the settings rows' engineUrl is not an input to the API root", () => {
  for (const file of ["parse/config.rs", "embed/config.rs"]) {
    const source = text(join(TAURI, file));
    // The row's value is handed to `resolve_with` to be judged, and nowhere
    // else is it read.
    expect(source.match(/engine_url/g)?.length).toBeGreaterThan(0);
    expect(source).toContain("engine_url::resolve_with(");
    expect(source).not.toMatch(/stored\s*\.engine_url\s*\.filter/);
    expect(source).not.toMatch(/engine_url\.unwrap_or/);
  }
});

test("the settings rows' engine never picks the parser or the embedder", () => {
  // The engine runs from the confirmed record (`engine_url::chosen`); the row
  // an agent can edit is read only to carry a local choice over, once.
  for (const file of ["parse/config.rs", "embed/config.rs"]) {
    const source = text(join(TAURI, file));
    expect(source).toContain("engine_url::chosen(&confirmed)");
    expect(source).not.toMatch(/stored\s*\.engine\s*\.as_deref\(\)\s*\.and_then\(Engine::parse\)\s*\.unwrap_or/);
  }
});

test("the frontend sends an address only through the confirming commands", () => {
  const writers = files(SRC, /\.(ts|tsx)$/)
    .filter((path) => /_set_engine_url/.test(text(path)))
    .map(rel);
  expect(writers).toEqual(["src/components/settings/shared/useEngineUrl.ts"]);
});
