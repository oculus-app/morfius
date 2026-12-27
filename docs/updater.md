# Updates

An installed Morfius asks GitHub for the latest release's `latest.json` when it
opens, and again whenever the student presses **Check for updates** in
Settings → About & Licenses. A newer, signed build installs on their say-so and
the app restarts into it. This is how a terms change or a takedown reaches
copies already installed: ship a release, and every copy offers it on its next
launch.

## Where

| Piece | Location |
| --- | --- |
| The plugin's config: public key, the one endpoint, the Windows install mode | `plugins.updater` in `app/src-tauri/tauri.conf.json` |
| `update_check`, `update_install`, their state and progress | `app/src-tauri/src/shell/updates/mod.rs` |
| Whether this build can verify anything (the placeholder key), and whether the Store owns this copy | `app/src-tauri/src/shell/updates/config.rs` |
| The quiet launch check | `useUpdateCheck` (`app/src/hooks/shell/useUpdateCheck.ts`), mounted in `AppLayout` |
| The status, check and install the UI reads | `app/src/stores/shell/updateStore.ts`, `app/src/lib/updates/` |
| Settings → About's Updates row; the dots on Settings and About | `app/src/components/settings/about/UpdateRow.tsx`, `Sidebar.tsx`, `SettingsNav.tsx` |
| Signed artifacts: only a release asks for them | `app/src-tauri/tauri.updater.conf.json`, `.github/workflows/release.yml` |
| The key check a release runs first | `app/scripts/updater-key.mjs` (`bun run updater:check`) |
| `latest.json`, written when a release is published | `.github/workflows/updater-manifest.yml`, `app/scripts/updater-manifest.mjs` |
| Tests | `app/scripts/updater.test.mjs`, `app/tests/stores/shell/updateStore.test.ts`, `app/tests/components/settings/updateRow.test.tsx` |

## The app checks quietly and installs on request

`tauri-plugin-updater` is registered, but the webview never calls it: no
capability grants an `updater:` or `process:` permission, and `check` and
`install` are commands of our own (`shell/updates`). That keeps the one thing
that needs care in Rust: stopping what the app started before the process ends.

- **Check.** `update_check` builds the updater from `plugins.updater`, asks
  the endpoint (20 s limit; a download has none) and answers `upToDate`,
  `available` (version, the release's notes, its date) or two states that never
  touch the network: `unconfigured` (the pubkey is still the placeholder, so
  this build could not verify an update) and `managed` (a Microsoft Store copy
  under `WindowsApps`, which the Store updates). It keeps the update it found.
- **Quiet.** The launch check runs five seconds after the window opens and says
  nothing: while it runs, if it fails (offline, no release yet), and when it
  finds nothing. When it finds a release, Settings in the rail and About in
  Settings' column get a brand dot, and the Updates row says so. No toast and no
  dialog: an update asks for a decision, so it waits where the student looks
  ([ui.md](./ui.md#one-colour-two-fonts-and-a-floating-card)).
- **Manual.** Check for updates shows Checking…, then the answer in the row. A
  failure is a destructive line in the row with the error, and Check for updates
  again; it never toasts. An update's notes are shown as the release wrote them,
  in a focusable, selectable scroller.
- **Install.** **Install and restart** downloads the artifact (percent and a
  bar in the row; Rust reports about 200 times however large it is), verifies
  its signature against the pubkey, installs it and restarts. A failed download,
  signature or install keeps the update, and Try again installs it. Installing
  stops running chats and syncs: the row says so beside the notes. A `tauri dev`
  build stops after the download is verified, with an error in the row, because
  an install replaces the folder the binary runs from (`target/debug`).
- **What ends the process.** On macOS `restart()` runs from a command's
  thread, so `RunEvent::Exit` runs and `shutdown_children` stops the agents, a
  whiteboard share and S1-mini's server. Windows' installer ends the process
  itself, past `RunEvent::Exit`, so the command calls `shutdown_children` before
  `install`.
- **Nothing in Settings makes a billed call**: this is a request to GitHub for
  a small JSON file. It is listed in Settings → About's data flows (and the
  README) as "Morfius updates": nothing of the student's is sent, and the
  download starts only on Install.

## A release is signed twice, by two keys

Apple's Developer ID signs and notarises the bundle for Gatekeeper
([development.md](./development.md#macos-releases-are-developer-id-signed-and-notarised)).
The updater has its own minisign key pair, which only proves an update came
from the Morfius release pipeline: the app checks the downloaded file's
signature against `plugins.updater.pubkey` before it installs anything, and
refuses it otherwise.

1. **The key check runs first** (`bun scripts/updater-key.mjs --release
   --export`, the first step after `bun install` in both jobs). It fails the
   run, with an error naming what is wrong, unless `plugins.updater.pubkey` is a
   real minisign public key (the placeholder
   `REPLACE_WITH_UPDATER_PUBLIC_KEY` is not), `TAURI_SIGNING_PRIVATE_KEY` is
   set, and the private key signs a scratch file as the key id of that public
   key. A mismatched pair would publish updates every installed copy refuses.
   It then writes the key and its password into the job's environment, so the
   build step's own `env` stays empty.
2. **The build asks for updater artifacts** with
   `--config src-tauri/tauri.updater.conf.json`
   (`bundle.createUpdaterArtifacts`). The base config never does, so a local
   `tauri build` needs no key. macOS gets `Morfius.app.tar.gz` and its `.sig`
   (attached as `Morfius_<version>_aarch64.app.tar.gz` and `….sig`, in place of
   the plain tarball the job used to make); Windows gets the NSIS installer and
   `Morfius_<version>_x64-setup.exe.sig`.
3. **The draft release holds the files.** The macOS job attaches its files to
   the draft prerelease as before; the Windows installer and its signature
   attach only once `OCULUS_WINDOWS_DISTRIBUTION_APPROVED` allows it
   ([development.md](./development.md#windows-packaging-separates-build-artifacts-from-public-distribution)).
4. **Publishing writes `latest.json`.** When the owner publishes the draft,
   `updater-manifest.yml` runs `updater-manifest.mjs`: from the published
   release it takes the version from the tag, the notes from the body (as
   edited), the date, and for each platform whose artifact is attached its URL
   and the text of its `.sig`, and uploads `latest.json` to the same release.
   A platform with no artifact attached is left out, so Windows copies see
   nothing until the installer is public. **Run workflow** with a tag rebuilds
   one.

The app reads
`https://github.com/oculus-app/morfius/releases/latest/download/latest.json`.
GitHub's `latest` skips pre-releases and drafts, so **publish the release as
the latest release, not as a pre-release**: the job's `gh release create` makes
a draft pre-release, and publishing it unchanged hides it from every copy. The
manifest job warns when the release is still marked pre-release.

## Setting it up (the owner, once)

Nothing here can be done from the repository: the private key must exist
nowhere else.

1. **Generate the key pair** on a trusted machine:

   ```sh
   cd app
   bunx tauri signer generate -w ~/.tauri/oculus-updater.key
   ```

   Choose a password (or none). It writes `oculus-updater.key` (private) and
   `oculus-updater.key.pub` (public). **Back up the private key and its
   password somewhere safe.** If they are lost, no release can ever update an
   installed copy again; students would have to download a new build by hand,
   and a new key needs a new build.
2. **Put the public key in the config.** Replace
   `REPLACE_WITH_UPDATER_PUBLIC_KEY` in `plugins.updater.pubkey` in
   `app/src-tauri/tauri.conf.json` with the contents of
   `oculus-updater.key.pub` (one base64 line). Commit it: it is public.
   `bun run updater:check` in `app/` says whether it is accepted.
3. **Add the repository secrets** (Settings → Secrets and variables → Actions):

   | Secret | What it is |
   | --- | --- |
   | `TAURI_SIGNING_PRIVATE_KEY` | The contents of `oculus-updater.key` (one base64 line) |
   | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Its password; leave the secret out, or empty, for none |

4. **Cut a release as usual** ([development.md](./development.md#ci-selects-checks-by-build-inputs-releases-are-cut-by-hand)):
   bump `version` in `tauri.conf.json` and `Cargo.toml`, push, run **Release**.
   Write the notes students will read (what changed, a terms change in plain
   words) into the draft release before publishing: they are what Settings →
   About shows.
5. **Publish the draft as the latest release** (untick *Set as a pre-release*).
   `Updater manifest` runs and attaches `latest.json`; check that it is in the
   release's assets.

The first release that carries the key is the first that can update itself.
Copies installed before it have no updater and need one manual install; there
is no way to reach them.

## Rules

- **A build with the placeholder never checks.** `update_check` answers
  `unconfigured` without a request, so `tauri dev` and a forked build never
  call GitHub. A release with the placeholder never starts: the key check fails
  it, and `updater.test.mjs` fails the build if the Rust and script
  placeholders drift apart.
- **One endpoint.** A second would be a second place to trust; the test pins
  the list to the latest release's `latest.json` over HTTPS.
- **A newer version only.** The plugin installs nothing that is not newer than
  the running version. It does not yet require the signature to name its
  version (`requireSignedVersion`), which stops a stale artifact being paired
  with a newer version number: the pinned Tauri CLI (2.11.2) does not write the
  version into signatures, so turning it on would reject every release. Bump
  `@tauri-apps/cli` to 2.12 or later, release once, then set it.
- **Key rotation breaks installed copies.** An installed app trusts the one
  pubkey it shipped with. To change the key, release a build with the new
  pubkey signed by the old key first; only then switch the secret.

## Testing it

The tests need no network or key: `bun run test` covers the key check, the
manifest, the workflows and the store and row, and `cargo test -p app --lib
updates` the config. To see an update offered in a running app without a
release, generate a throwaway pair (`bunx tauri signer generate --ci -p "" -w
<scratch>/k`), serve a `latest.json` with a higher version from a local server,
and start the dev app with an override:

```sh
cd app && bun run tauri dev --config '{"plugins":{"updater":{"pubkey":"<the .pub line>","endpoints":["http://127.0.0.1:8099/latest.json"],"dangerousInsecureTransportProtocol":true}}}'
```

The row then offers that version, and Install downloads and verifies the file
served at the manifest's `url`, signed with the throwaway key, before stopping
with the dev build's error: a tampered file fails at the signature instead. A
real install needs a built, signed bundle, and the update to be a newer signed
build of it.

## Not covered

- Installing an update on a real machine: macOS and the Windows NSIS installer
  were not run end to end here.
- Windows keeps `oculus-keyd.exe` resident, outside the app's Job Object
  ([windows.md](./windows.md)). Replacing it in an in-place NSIS update while it
  runs has not been tried; an MSIX copy is updated by the Store and never
  reaches this path.
- macOS asks one keychain prompt after an update, as for any changed keyd
  ([development.md](./development.md#oculus-keyd-is-built-apart-so-its-signature-only-changes-with-its-source)).
