// The updater signing key, checked before a release builds (docs/updater.md).
//
//   bun scripts/updater-key.mjs            the public key in tauri.conf.json is a real one
//   bun scripts/updater-key.mjs --release  and TAURI_SIGNING_PRIVATE_KEY signs for it
//   ... --release --export                 and write the key where the build reads it
//                                          (the job's GITHUB_ENV)
//
// A release signed with another key, or built with the placeholder, would
// publish updates no installed copy can verify, which is the one thing an
// updater must never do quietly: so it fails here, before the long build.
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, rust } from "./runtime.mjs";

/** The pubkey the repository ships until the owner generates a key. The Rust
 *  side (`shell/updates/config.rs`) holds the same string. */
export const PLACEHOLDER = "REPLACE_WITH_UPDATER_PUBLIC_KEY";

export const CONF = join(rust, "tauri.conf.json");

const GENERATE = "Run `cd app && bunx tauri signer generate -w ~/.tauri/oculus-updater.key`, put the printed public key in `plugins.updater.pubkey` in app/src-tauri/tauri.conf.json, and add the private key as the TAURI_SIGNING_PRIVATE_KEY repository secret (docs/updater.md).";

export const readPubkey = (conf = JSON.parse(readFileSync(CONF, "utf8"))) => conf.plugins?.updater?.pubkey;

const decode = (b64) => Buffer.from(String(b64).trim(), "base64").toString("utf8");

/** The 8-byte key id of a minisign public key or signature, as hex. Both are
 *  base64 of a comment line and a base64 line of `Ed`, the id, then the key or
 *  the signature. */
export function keyId(b64) {
  const lines = decode(b64).split("\n");
  const raw = Buffer.from((lines[1] ?? "").trim(), "base64");
  if (raw.length < 10 || raw.toString("latin1", 0, 2).toUpperCase() !== "ED") return null;
  return raw.subarray(2, 10).toString("hex");
}

/** Why a pubkey cannot be shipped, or null. */
export function pubkeyProblem(pubkey) {
  if (typeof pubkey !== "string" || pubkey.trim() === "") return "plugins.updater.pubkey is empty.";
  if (pubkey.trim() === PLACEHOLDER) {
    return `plugins.updater.pubkey is still the placeholder ${PLACEHOLDER}, so no installed copy could verify an update.`;
  }
  if (!decode(pubkey).startsWith("untrusted comment: minisign public key") || keyId(pubkey) === null) {
    return "plugins.updater.pubkey is not a public key printed by `tauri signer generate`: paste its whole base64 line, not the file's path or the private key.";
  }
  return null;
}

/** Signs a scratch file with the private key and compares the signature's key
 *  id with the pubkey's: a key pair that does not match fails every update. */
export function privateKeyProblem(pubkey, privateKey, password = "", run = spawnSync) {
  if (!privateKey?.trim()) return "TAURI_SIGNING_PRIVATE_KEY is empty: add the private key `tauri signer generate` wrote as that repository secret.";
  const dir = mkdtempSync(join(tmpdir(), "oculus-updater-key-"));
  try {
    const file = join(dir, "probe");
    writeFileSync(file, "oculus updater key check\n");
    const signed = run("bun", ["tauri", "signer", "sign", file], {
      cwd: app,
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY: privateKey, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password },
    });
    if (signed.status !== 0) {
      return `TAURI_SIGNING_PRIVATE_KEY could not sign (wrong TAURI_SIGNING_PRIVATE_KEY_PASSWORD, or not a key from \`tauri signer generate\`): ${String(signed.stderr || signed.stdout || signed.error).trim()}`;
    }
    const signature = readFileSync(`${file}.sig`, "utf8");
    if (keyId(signature) !== keyId(pubkey)) {
      return `TAURI_SIGNING_PRIVATE_KEY signs as key ${keyId(signature)}, but plugins.updater.pubkey is key ${keyId(pubkey)}: every update it signed would fail to verify. Put the matching public key in tauri.conf.json.`;
    }
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** One `NAME<<DELIM` entry for GITHUB_ENV, which takes values on one line or
 *  between a delimiter. The key is one line, but a password need not be. */
export function envEntry(name, value) {
  let delimiter = "OCULUS_ENV_EOF";
  while (value.includes(delimiter)) delimiter += "_";
  return `${name}<<${delimiter}\n${value}\n${delimiter}\n`;
}

function main(argv, env) {
  const release = argv.includes("--release");
  const fail = (message) => {
    // A workflow annotation on CI, plain text for the owner at a terminal.
    console.error(env.GITHUB_ACTIONS ? `::error title=Updater signing key::${message}` : `updater key: ${message}`);
    console.error(GENERATE);
    process.exit(1);
  };
  const pubkey = readPubkey();
  const problem = pubkeyProblem(pubkey);
  if (problem) fail(problem);
  if (!release) {
    console.log("updater key: the public key in tauri.conf.json is a real one.");
    return;
  }
  const privateKey = env.TAURI_SIGNING_PRIVATE_KEY ?? "";
  const password = env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? "";
  const keyProblem = privateKeyProblem(pubkey, privateKey, password);
  if (keyProblem) fail(keyProblem);
  console.log("updater key: the private key signs for the public key in tauri.conf.json.");
  if (argv.includes("--export")) {
    if (!env.GITHUB_ENV) fail("--export writes to GITHUB_ENV, which is not set.");
    // The build step's `env` stays empty (bundle-config.test.mjs); the key
    // reaches it through the job's environment instead.
    appendFileSync(
      env.GITHUB_ENV,
      envEntry("TAURI_SIGNING_PRIVATE_KEY", privateKey) + envEntry("TAURI_SIGNING_PRIVATE_KEY_PASSWORD", password),
    );
  }
}

if (import.meta.main) main(process.argv.slice(2), process.env);
