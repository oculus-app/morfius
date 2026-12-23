import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The product is Morfius. What a user sees (the bundle, the windows, the
// permission prompts, the helper macOS lists) and what goes over the wire
// (User-Agents) must not say "Oculus", the repository's old name. The
// identifier, the data folder and the `oculus` CLI keep it, so an install's
// data and sessions stay where they are (docs/architecture.md).

const APP = join(import.meta.dir, "../..");
const read = (path: string) => readFileSync(join(APP, path), "utf8");
const json = (path: string) => JSON.parse(read(path));

test("the bundle and its windows are named Morfius, and the identifier is unchanged", () => {
  const conf = json("src-tauri/tauri.conf.json");
  expect(conf.productName).toBe("Morfius");
  expect(conf.identifier).toBe("com.tchan.oculus");
  expect(conf.app.windows.map((w: { title: string }) => w.title)).toEqual(["Morfius"]);
  expect(json("src-tauri/tauri.windows.conf.json").app.windows.map((w: { title: string }) => w.title)).toEqual(["Morfius"]);
});

test("the permission prompts and the helper app name the product, not the old name", () => {
  expect(read("src-tauri/Info.plist")).not.toContain("Oculus");
  expect(read("keyd/bundle/Info.plist")).not.toContain("Oculus");
  expect(read("src-tauri/tauri.macos.conf.json")).not.toContain("Oculus");
});

test("requests carry Morfius, never Oculus, as the app's name", () => {
  const code = (path: string) => read(path).split("#[cfg(test)]")[0].split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  for (const path of ["keyd/core/src/user_agent.rs", "src-tauri/src/harness/app/extras/site_icon/http.rs"]) {
    expect(code(path)).not.toContain("Oculus");
  }
  expect(read("keyd/core/src/user_agent.rs")).toContain('pub const APP: &str = "Morfius";');
});
