import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { UrlSettings, useEngineUrl } from "./useEngineUrl";

interface Props {
  url: ReturnType<typeof useEngineUrl>;
  settings: UrlSettings | null;
  label: string;
  /** The field's accessible name. */
  ariaLabel: string;
  /** What is sent to the address, for the confirmation: "your MinerU token and
   *  every PDF". */
  sends: string;
}

/**
 * The address an engine is sent to. Saving an address away from this computer
 * asks first, naming the host and what goes there. Only this page can change
 * the address (docs/harness.md); an agent cannot.
 */
export function EngineUrlRow({ url, settings, label, ariaLabel, sends }: Props) {
  const host = url.pending?.host ?? "";
  return (
    <div className="py-2">
      <div className="settings-row flex items-center justify-between gap-4">
        <div>
          <p className="text-xs text-foreground">{label}</p>
          <p className="text-[11px] text-muted-foreground">
            Empty uses {settings?.default_base_url ?? "the default"}.
          </p>
        </div>
        <div className="settings-actions flex items-center gap-2">
          <Input
            aria-label={ariaLabel}
            type="url"
            autoComplete="off"
            spellCheck={false}
            value={url.draft}
            onChange={(event) => url.setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void url.save();
            }}
            placeholder={settings?.default_base_url ?? ""}
            className="h-7 w-56 text-xs"
          />
          <Button size="xs" disabled={url.saving} onClick={() => void url.save()}>
            {url.saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
      {settings?.url_unconfirmed ? (
        <p className="mt-2 text-[11px] leading-relaxed text-warning" data-selectable>
          A different address is saved in the settings file and was never confirmed here, so
          nothing is sent to it and this stays stopped until you save an address or clear the
          field.
        </p>
      ) : null}
      {settings?.url_error ? (
        <p className="mt-2 text-[11px] leading-relaxed text-destructive" data-selectable>
          The confirmed address could not be read ({settings.url_error}). Nothing is sent until it
          can.
        </p>
      ) : null}
      {url.note ? (
        <p className="mt-2 text-[11px] leading-relaxed text-destructive">{url.note}</p>
      ) : null}

      <Dialog open={!!url.pending} onOpenChange={(open) => !open && !url.saving && url.cancel()}>
        <DialogContent className="sm:max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Send your files to {host}?</DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-2.5">
                <p>
                  Morfius will send {sends} to <span className="font-medium text-foreground">{host}</span>
                  . It is not on this computer.
                </p>
                <p>
                  Only continue if you set this server up or trust whoever runs it. No chat agent
                  can change this address; it changes only here, after you confirm.
                </p>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={url.cancel} disabled={url.saving}>
              Cancel
            </Button>
            <Button onClick={() => void url.confirm()} disabled={url.saving}>
              {url.saving ? "Saving…" : `Send to ${host}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
