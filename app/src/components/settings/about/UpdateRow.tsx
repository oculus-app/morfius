import { ArrowsClockwise, CircleNotch } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { downloadPercent, releaseDate } from "@/lib/updates/format";
import { useUpdateStore, type UpdateStatus } from "@/stores/shell/updateStore";

/** Settings → About's Updates row: what the launch check found, Check for
 *  updates, and for a newer release its notes and Install and restart. A
 *  failure is said in the row, never as a toast (docs/updater.md). */
export function UpdateRow() {
  const status = useUpdateStore((s) => s.status);
  const check = useUpdateStore((s) => s.check);
  const install = useUpdateStore((s) => s.install);

  const update = "update" in status ? status.update : null;
  const working = status.kind === "downloading" || status.kind === "installing";
  const percent = status.kind === "downloading" ? downloadPercent(status.downloaded, status.total) : null;

  return (
    <div className="py-2">
      <div className="settings-row flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Updates</p>
          <p className="mt-0.5 text-xs text-foreground tabular-nums" aria-live="polite">
            {describe(status)}
          </p>
        </div>
        <div className="settings-actions flex shrink-0 items-center gap-2">
          {status.kind === "available" || (status.kind === "failed" && update) ? (
            <Button size="xs" onClick={() => void install()}>
              {status.kind === "failed" ? "Try again" : "Install and restart"}
            </Button>
          ) : null}
          {status.kind === "unconfigured" || status.kind === "managed" || working ? null : (
            <Button
              variant="outline"
              size="xs"
              disabled={status.kind === "checking"}
              onClick={() => void check()}
            >
              {status.kind === "checking" ? (
                <CircleNotch aria-hidden className="animate-spin" />
              ) : (
                <ArrowsClockwise aria-hidden />
              )}
              Check for updates
            </Button>
          )}
        </div>
      </div>

      {status.kind === "downloading" ? (
        <Progress value={percent ?? 0} className="mt-1.5 h-1" indicatorClassName="bg-brand" aria-label="Download progress" />
      ) : null}

      {status.kind === "failed" ? (
        <p className="mt-2 text-[11px] leading-relaxed text-destructive" data-selectable>
          {status.message}
        </p>
      ) : null}

      {update ? <ReleaseNotes version={update.version} notes={update.notes} /> : null}
    </div>
  );
}

function describe(status: UpdateStatus): string {
  switch (status.kind) {
    case "idle":
      return "Morfius looks for a newer version when it opens.";
    case "checking":
      return "Checking…";
    case "upToDate":
      return "Morfius is up to date.";
    case "unconfigured":
      return "This build has no update key, so it can't update itself.";
    case "managed":
      return "The Microsoft Store updates this copy.";
    case "available": {
      const date = releaseDate(status.update.published);
      return `Version ${status.update.version} is available${date ? `, released ${date}` : ""}.`;
    }
    case "downloading": {
      const percent = downloadPercent(status.downloaded, status.total);
      return `Downloading version ${status.update.version}${percent === null ? "…" : `… ${percent}%`}`;
    }
    case "installing":
      return `Installing version ${status.update.version}. Morfius restarts when it's done.`;
    case "failed":
      return status.update ? `Couldn't install version ${status.update.version}.` : "Couldn't check for updates.";
  }
}

/** The release's notes in their own scroller, focusable so the keyboard can
 *  read a long one, with what installing does to the running app. */
function ReleaseNotes({ version, notes }: { version: string; notes: string | null }) {
  return (
    <div className="mt-3">
      {notes ? (
        <>
          <p className="mb-1 text-[11px] text-muted-foreground">What's new in {version}</p>
          <pre
            data-selectable
            tabIndex={0}
            aria-label={`Release notes for ${version}`}
            className="max-h-48 overflow-auto rounded-md border border-border-subtle bg-muted/40 p-3 font-sans text-xs/relaxed whitespace-pre-wrap text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {notes}
          </pre>
        </>
      ) : null}
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        Installing restarts Morfius. Chats and syncs that are running stop; your library stays as it is.
      </p>
    </div>
  );
}
