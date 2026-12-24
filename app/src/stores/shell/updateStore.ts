import { create } from "zustand";
import { checkForUpdate, installUpdate, type UpdateInfo } from "@/lib/updates/updates";

/** Where an update is, for Settings → About and the dot on its rail items. */
export type UpdateStatus =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "upToDate" }
  /** This build has no update key (`docs/updater.md`). */
  | { kind: "unconfigured" }
  /** The Microsoft Store updates this copy. */
  | { kind: "managed" }
  | { kind: "available"; update: UpdateInfo }
  | { kind: "downloading"; update: UpdateInfo; downloaded: number; total: number | null }
  | { kind: "installing"; update: UpdateInfo }
  /** `update` is set once a check found one, so Try again installs it. */
  | { kind: "failed"; message: string; update: UpdateInfo | null };

/** An update is known and waiting, being installed, or failed to install. */
export function updateOf(status: UpdateStatus): UpdateInfo | null {
  switch (status.kind) {
    case "available":
    case "downloading":
    case "installing":
    case "failed":
      return status.update;
    default:
      return null;
  }
}

interface UpdateState {
  status: UpdateStatus;
  /** `quiet` is the launch check: it shows nothing while it runs and, if it
   *  fails (offline, no release yet), nothing after. */
  check: (options?: { quiet?: boolean }) => Promise<void>;
  install: () => Promise<void>;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const busy = (status: UpdateStatus) =>
  status.kind === "checking" || status.kind === "downloading" || status.kind === "installing";

export const useUpdateStore = create<UpdateState>((set, get) => ({
  status: { kind: "idle" },
  check: async ({ quiet = false } = {}) => {
    if (busy(get().status)) return;
    const before = get().status;
    set({ status: { kind: "checking" } });
    try {
      const found = await checkForUpdate();
      if (found.state === "available") {
        const { state: _, ...update } = found;
        set({ status: { kind: "available", update } });
      } else {
        set({ status: { kind: found.state } });
      }
    } catch (error) {
      if (quiet) {
        console.warn("update check failed", error);
        set({ status: before });
      } else {
        set({ status: { kind: "failed", message: message(error), update: updateOf(before) } });
      }
    }
  },
  install: async () => {
    const update = updateOf(get().status);
    if (!update || busy(get().status)) return;
    set({ status: { kind: "downloading", update, downloaded: 0, total: null } });
    try {
      await installUpdate((progress) => {
        if (progress.event === "installing") set({ status: { kind: "installing", update } });
        else set({ status: { kind: "downloading", update, downloaded: progress.downloaded, total: progress.total } });
      });
    } catch (error) {
      set({ status: { kind: "failed", message: message(error), update } });
    }
  },
}));
