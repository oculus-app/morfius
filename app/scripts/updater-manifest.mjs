// Writes `latest.json` for a published release and attaches it to it
// (docs/updater.md). Installed copies read the latest release's copy of this
// file; it names, for each platform, the signed artifact `tauri build` made
// and the signature its `.sig` holds.
//
//   bun scripts/updater-manifest.mjs v0.2.0          writes latest.json and uploads it
//   bun scripts/updater-manifest.mjs v0.2.0 --print  prints it, uploads nothing
//
// It reads the release as published, so the notes are the ones the owner
// edited, and a platform appears only if its artifact is attached: the
// Windows installer waits for its own approval (docs/development.md).
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Updater target → the asset that carries it. A macOS update is the signed
 *  `.app` tarball; a Windows one is the NSIS installer itself. */
export const PLATFORMS = [
  { target: "darwin-aarch64", asset: /^Morfius_.+_aarch64\.app\.tar\.gz$/ },
  { target: "windows-x86_64", asset: /^Morfius_.+_x64-setup\.exe$/ },
];

/** `v0.2.0` → `0.2.0`; anything that is not a plain version is refused. */
export function versionOf(tag) {
  const version = String(tag).replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`"${tag}" is not a release tag like v1.2.3.`);
  }
  return version;
}

/**
 * @param {{tag: string, repo: string, notes: string | null, publishedAt: string | null,
 *          assets: string[], signatures: Record<string, string>}} release
 *   `signatures` maps an asset's name to the text of its `.sig` asset.
 */
export function buildManifest({ tag, repo, notes, publishedAt, assets, signatures }) {
  const platforms = {};
  for (const { target, asset } of PLATFORMS) {
    const matches = assets.filter((name) => asset.test(name));
    if (matches.length > 1) throw new Error(`${target} has ${matches.length} artifacts (${matches.join(", ")}); expected one.`);
    if (matches.length === 0) continue;
    const [name] = matches;
    const signature = signatures[name]?.trim();
    if (!signature) throw new Error(`${name} is attached without ${name}.sig: it was built without TAURI_SIGNING_PRIVATE_KEY.`);
    platforms[target] = { signature, url: `https://github.com/${repo}/releases/download/${tag}/${name}` };
  }
  if (Object.keys(platforms).length === 0) {
    throw new Error(`${tag} has no updater artifact attached (${PLATFORMS.map((p) => p.asset).join(", ")}).`);
  }
  return {
    version: versionOf(tag),
    notes: (notes ?? "").trim(),
    ...(publishedAt ? { pub_date: new Date(publishedAt).toISOString() } : {}),
    platforms,
  };
}

function gh(args, options = {}) {
  const result = spawnSync("gh", args, { encoding: "utf8", windowsHide: true, ...options });
  if (result.status !== 0) throw new Error(`gh ${args.join(" ")} failed: ${(result.stderr || result.error || "").toString().trim()}`);
  return result.stdout;
}

function main(argv, env) {
  const tag = argv.find((arg) => !arg.startsWith("--"));
  if (!tag) throw new Error("usage: updater-manifest.mjs <tag> [--print]");
  const repo = env.GH_REPO || env.GITHUB_REPOSITORY;
  if (!repo) throw new Error("GH_REPO (owner/name) is not set.");
  const release = JSON.parse(gh(["release", "view", tag, "--json", "assets,body,isDraft,isPrerelease,publishedAt"]));
  if (release.isDraft) throw new Error(`${tag} is still a draft: its assets are not public, so latest.json would point nowhere.`);
  const assets = release.assets.map((a) => a.name);
  const dir = mkdtempSync(join(tmpdir(), "oculus-manifest-"));
  try {
    gh(["release", "download", tag, "--dir", dir, "--pattern", "*.sig", "--clobber"]);
    const signatures = {};
    for (const name of assets.filter((n) => n.endsWith(".sig"))) {
      signatures[name.slice(0, -4)] = readFileSync(join(dir, name), "utf8");
    }
    const manifest = buildManifest({ tag, repo, notes: release.body, publishedAt: release.publishedAt, assets, signatures });
    const text = `${JSON.stringify(manifest, null, 2)}\n`;
    if (argv.includes("--print")) return console.log(text);
    const file = join(dir, "latest.json");
    writeFileSync(file, text);
    gh(["release", "upload", tag, file, "--clobber"]);
    console.log(`latest.json for ${tag}: ${Object.keys(manifest.platforms).join(", ")}`);
    if (release.isPrerelease) {
      // `releases/latest/download/` skips prereleases, which is where the app looks.
      console.log(`::warning title=Not the latest release::${tag} is marked pre-release, so installed copies will not see it. Edit the release and set it as the latest release.`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  try {
    main(process.argv.slice(2), process.env);
  } catch (error) {
    console.error(`::error title=Updater manifest::${error.message}`);
    process.exit(1);
  }
}
