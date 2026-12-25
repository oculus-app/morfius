// The updater's pieces only work together: the key in tauri.conf.json, the
// signature CI makes with its secret, the artifacts the release attaches, the
// latest.json built from them, and what the app is allowed to call. A release
// that gets one wrong publishes updates nobody can install, quietly.
import { expect, test } from "bun:test";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PLACEHOLDER, envEntry, keyId, privateKeyProblem, pubkeyProblem, readPubkey } from "./updater-key.mjs";
import { PLATFORMS, buildManifest, versionOf } from "./updater-manifest.mjs";
import { app, rust } from "./runtime.mjs";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const text = (...path) => readFileSync(join(app, "..", ...path), "utf8");
const conf = json(join(rust, "tauri.conf.json"));
const release = Bun.YAML.parse(text(".github", "workflows", "release.yml"));
const manifestWorkflow = Bun.YAML.parse(text(".github", "workflows", "updater-manifest.yml"));

// A throwaway pair from `tauri signer generate`, and a signature it made. Only
// public halves are here: the private key was never saved.
const PUBKEY = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEQxOTBCMUJDQTU4NjQwRDAKUldUUVFJYWx2TEdRMGZOMlg4dXBiY0N0dUxvRGpCZ0lMK2NSMkJ3SlNsZHh6c0FwNC9sWlVEYUwK";
const SIGNATURE = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUUVFJYWx2TEdRMFJaSlZ0bkJ0Y1NLMllqQm9ra1U3enZ2S3RPdlZWL29peEdzbHU1MmNZZVdoVkh3Z05DVjRXSE1yUzFOT3pDUzVLQkljU2I1VjdibFdJMEhzSjNFVmc0PQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4MDEyMDI2CWZpbGU6ZmlsZS5iaW4KOGVMYTRsVlJLTkI4Zk4veTZkcDVlV1NiY24ydzJ0dDV3RC82UHFMY1lBSDJDdmR2bUhtWkYvMlB1ODNtZkZBaTBEb2dSaGdYR3pqTUQ4Sjl3R2lCREE9PQo=";
const KEY_ID = "d04086a5bcb190d1".replace(/(..)(..)(..)(..)(..)(..)(..)(..)/, "$1$2$3$4$5$6$7$8");

/** A signature as another key would have made it. */
function signedBy(id) {
  const lines = Buffer.from(SIGNATURE, "base64").toString("utf8").split("\n");
  const raw = Buffer.from(lines[1], "base64");
  Buffer.from(id, "hex").copy(raw, 2);
  lines[1] = raw.toString("base64");
  return Buffer.from(lines.join("\n")).toString("base64");
}

test("a key id is read from a public key and from a signature alike", () => {
  expect(keyId(PUBKEY)).toBe(keyId(SIGNATURE));
  expect(keyId(PUBKEY)).toBe(KEY_ID);
  expect(keyId("not base64 of a key")).toBeNull();
});

test("the repository's pubkey is the placeholder or a real minisign key", () => {
  const pubkey = readPubkey(conf);
  if (pubkey === PLACEHOLDER) return;
  expect(pubkeyProblem(pubkey)).toBeNull();
});

test("the placeholder, an empty key and a private key are all refused, saying why", () => {
  expect(pubkeyProblem(PLACEHOLDER)).toContain("placeholder");
  expect(pubkeyProblem("")).toContain("empty");
  expect(pubkeyProblem(undefined)).toContain("empty");
  expect(pubkeyProblem(SIGNATURE)).toContain("not a public key");
  expect(pubkeyProblem(PUBKEY)).toBeNull();
});

test("the Rust side names the same placeholder", () => {
  const source = readFileSync(join(rust, "src", "shell", "updates", "config.rs"), "utf8");
  expect(source).toContain(`PUBKEY_PLACEHOLDER: &str = "${PLACEHOLDER}"`);
});

/** `bun tauri signer sign <file>`, standing in: writes <file>.sig. */
const signer = (signature, status = 0) => (_cmd, args) => {
  if (status === 0) writeFileSync(`${args.at(-1)}.sig`, signature);
  return { status, stderr: "bad password", stdout: "" };
};

test("a private key must sign for the pubkey in the config", () => {
  expect(privateKeyProblem(PUBKEY, "", "", signer(SIGNATURE))).toContain("empty");
  expect(privateKeyProblem(PUBKEY, "key", "", signer(SIGNATURE))).toBeNull();
  const wrong = privateKeyProblem(PUBKEY, "key", "", signer(signedBy("0102030405060708")));
  expect(wrong).toContain("0102030405060708");
  expect(wrong).toContain(KEY_ID);
  expect(privateKeyProblem(PUBKEY, "key", "pw", signer(SIGNATURE, 1))).toContain("bad password");
});

test("the signing probe is cleaned up and never puts the key on the command line", () => {
  const before = readdirSync(tmpdir()).filter((n) => n.startsWith("oculus-updater-key-")).length;
  let seen;
  privateKeyProblem(PUBKEY, "secret-key", "secret-pw", (cmd, args, options) => {
    seen = { args, env: options.env };
    return signer(SIGNATURE)(cmd, args);
  });
  expect(seen.args.join(" ")).not.toContain("secret");
  expect(seen.env.TAURI_SIGNING_PRIVATE_KEY).toBe("secret-key");
  expect(seen.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD).toBe("secret-pw");
  expect(readdirSync(tmpdir()).filter((n) => n.startsWith("oculus-updater-key-")).length).toBe(before);
});

test("an env entry's delimiter never appears in its value", () => {
  expect(envEntry("K", "v")).toBe("K<<OCULUS_ENV_EOF\nv\nOCULUS_ENV_EOF\n");
  const entry = envEntry("K", "a\nOCULUS_ENV_EOF\nb");
  expect(entry.split("\n")[0]).toBe("K<<OCULUS_ENV_EOF_");
});

const TAG = "v0.2.0";
const mac = "Morfius_0.2.0_aarch64.app.tar.gz";
const win = "Morfius_0.2.0_x64-setup.exe";
const sigs = { [mac]: "MACSIG\n", [win]: "WINSIG\n" };

test("latest.json names each attached platform's artifact and signature", () => {
  const manifest = buildManifest({
    tag: TAG,
    repo: "oculus-app/morfius",
    notes: "  Terms updated.\n",
    publishedAt: "2026-12-23T01:02:03Z",
    assets: [mac, `${mac}.sig`, win, `${win}.sig`, "Morfius_0.2.0_aarch64.dmg", "FFMPEG-LICENSE.txt"],
    signatures: sigs,
  });
  expect(manifest).toEqual({
    version: "0.2.0",
    notes: "Terms updated.",
    pub_date: "2026-12-23T01:02:03.000Z",
    platforms: {
      "darwin-aarch64": { signature: "MACSIG", url: `https://github.com/oculus-app/morfius/releases/download/v0.2.0/${mac}` },
      "windows-x86_64": { signature: "WINSIG", url: `https://github.com/oculus-app/morfius/releases/download/v0.2.0/${win}` },
    },
  });
});

test("a platform whose artifact is not attached is left out, and none at all is an error", () => {
  const base = { tag: TAG, repo: "o/r", notes: null, publishedAt: null };
  const onlyMac = buildManifest({ ...base, assets: [mac, `${mac}.sig`], signatures: { [mac]: "S" } });
  expect(Object.keys(onlyMac.platforms)).toEqual(["darwin-aarch64"]);
  expect(onlyMac.notes).toBe("");
  expect(onlyMac.pub_date).toBeUndefined();
  expect(() => buildManifest({ ...base, assets: ["Morfius_0.2.0_aarch64.dmg"], signatures: {} })).toThrow("no updater artifact");
});

test("an artifact without its signature is refused, as is a second artifact for a platform", () => {
  const base = { tag: TAG, repo: "o/r", notes: "", publishedAt: null };
  expect(() => buildManifest({ ...base, assets: [mac], signatures: {} })).toThrow("TAURI_SIGNING_PRIVATE_KEY");
  expect(() => buildManifest({ ...base, assets: [mac, "Morfius_0.2.1_aarch64.app.tar.gz"], signatures: sigs })).toThrow("expected one");
});

test("only a plain version tag is a release", () => {
  expect(versionOf("v1.2.3")).toBe("1.2.3");
  expect(versionOf("1.2.3-rc.1")).toBe("1.2.3-rc.1");
  for (const bad of ["latest", "v1.2", "ffmpeg-8.1.3-oculus2", "v1.2.3/../x"]) expect(() => versionOf(bad), bad).toThrow();
});

test("the macOS and Windows artifacts are named as the release workflow names them", () => {
  const run = release.jobs.bundle.steps.find((s) => s.name?.startsWith("Package the .dmg")).run;
  expect(run).toContain('"$out/Morfius_${APP_VERSION}_aarch64.app.tar.gz"');
  expect(run).toContain('"$out/Morfius_${APP_VERSION}_aarch64.app.tar.gz.sig"');
  expect(PLATFORMS[0].asset.test("Morfius_0.2.0_aarch64.app.tar.gz")).toBe(true);
  // Tauri's NSIS name: <productName>_<version>_<arch>-setup.exe.
  expect(PLATFORMS[1].asset.test(`${conf.productName}_${conf.version}_x64-setup.exe`)).toBe(true);
});

test("the updater reads one HTTPS endpoint, GitHub's latest release, and no permission is granted for it", () => {
  const updater = conf.plugins.updater;
  expect(updater.endpoints).toEqual(["https://github.com/oculus-app/morfius/releases/latest/download/latest.json"]);
  for (const name of readdirSync(join(rust, "capabilities"))) {
    const grants = JSON.stringify(json(join(rust, "capabilities", name)));
    expect(grants, name).not.toContain("updater:");
    expect(grants, name).not.toContain("process:");
  }
});

test("updater artifacts are asked for by the release alone, so a local build needs no key", () => {
  expect(conf.bundle.createUpdaterArtifacts).toBeUndefined();
  expect(json(join(rust, "tauri.updater.conf.json"))).toEqual({ bundle: { createUpdaterArtifacts: true } });
  const mac = release.jobs.bundle.steps.find((s) => s.uses?.startsWith("tauri-apps/tauri-action@"));
  const windows = release.jobs.windows.steps.find((s) => s.uses?.startsWith("tauri-apps/tauri-action@"));
  expect(release.jobs.bundle.strategy.matrix.include.map((m) => m.args)).toEqual(["--config src-tauri/tauri.updater.conf.json"]);
  expect(mac.with.args).toBe("${{ matrix.args }}");
  expect(windows.with.args).toContain("--config src-tauri/tauri.updater.conf.json");
});

test("a release checks the updater key before it builds, on both platforms", () => {
  for (const name of ["bundle", "windows"]) {
    const steps = release.jobs[name].steps;
    const gate = steps.find((s) => s.name === "Check the updater signing key");
    expect(gate, name).toBeDefined();
    expect(gate.run).toBe("bun scripts/updater-key.mjs --release --export");
    expect(gate.env.TAURI_SIGNING_PRIVATE_KEY).toBe("${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}");
    expect(gate.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD).toBe("${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}");
    const build = steps.find((s) => s.uses?.startsWith("tauri-apps/tauri-action@"));
    expect(steps.indexOf(gate), name).toBeLessThan(steps.indexOf(build));
  }
  // The Windows installer's signature travels with it into the release.
  const retained = release.jobs.windows.steps.find((s) => s.name?.startsWith("Retain the Windows installer"));
  expect(retained.with.path).toContain("nsis/*.exe.sig");
});

test("latest.json is written when a release is published, and can be rebuilt by hand", () => {
  expect(manifestWorkflow.on.release.types).toEqual(["published"]);
  expect(manifestWorkflow.on.workflow_dispatch.inputs.tag.required).toBe(true);
  expect(manifestWorkflow.permissions).toEqual({ contents: "write" });
  const step = manifestWorkflow.jobs.manifest.steps.find((s) => s.run?.includes("updater-manifest.mjs"));
  // The tag is data in the environment, never spliced into the shell.
  expect(step.run).toBe('bun app/scripts/updater-manifest.mjs "$TAG"');
  expect(step.env.TAG).toContain("github.event.release.tag_name");
});

