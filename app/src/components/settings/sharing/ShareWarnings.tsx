import { useId, useState } from "react";
import { CaretRight, Warning } from "@phosphor-icons/react";
import { Fold } from "@/components/ui/Fold";
import { cn } from "@/lib/utils";

/** The share dialog's and Settings → Device sharing's warnings: who can edit
 *  leads, that it is not encrypted stays in view, the network notes fold. */
export function ShareWarnings({
  lead,
  unencrypted,
  details,
}: {
  lead: string;
  unencrypted: string;
  details: readonly string[];
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-start gap-2.5 rounded-lg bg-warning/10 px-3 py-2.5 text-[13px] font-medium text-foreground">
        <Warning size={14} aria-hidden className="mt-0.5 shrink-0 text-warning" />
        {lead}
      </p>
      <p className="text-xs/relaxed text-foreground">{unencrypted}</p>
      <div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="flex cursor-pointer items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <CaretRight size={11} aria-hidden className={cn("transition-transform will-change-transform", open && "rotate-90")} />
          Network details
        </button>
        <Fold open={open} className="pt-1.5">
          <ul id={id} className="flex list-disc flex-col gap-1 pl-4 text-[11px] leading-relaxed text-muted-foreground">
            {details.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Fold>
      </div>
    </div>
  );
}
