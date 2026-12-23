import { Channel, invoke } from "@tauri-apps/api/core";

/** What `update_check` answers (`app/src-tauri/src/shell/updates/mod.rs`). */
export type UpdateCheck =
  | { state: "managed" }
  | { state: "unconfigured" }
  | { state: "upToDate" }
  | ({ state: "available" } & UpdateInfo);

/** The newer release a check found. `notes` are the release's notes, as
 *  written on GitHub; `published` is `latest.json`'s `pub_date`. */
export interface UpdateInfo {
  version: string;
  currentVersion: string;
  notes: string | null;
  published: string | null;
}

/** What `update_install` reports while it works. */
export type InstallProgress =
  | { event: "downloading"; downloaded: number; total: number | null }
  | { event: "installing" };

export function checkForUpdate(): Promise<UpdateCheck> {
  return invoke<UpdateCheck>("update_check");
}

/** Downloads, verifies and installs the update the last check found, then
 *  restarts. It resolves only if it did not: a restart ends the page. */
export function installUpdate(onProgress: (progress: InstallProgress) => void): Promise<void> {
  const channel = new Channel<InstallProgress>();
  channel.onmessage = onProgress;
  return invoke<void>("update_install", { onProgress: channel });
}
