import { useId, useState, type ReactNode } from "react";
import { CaretRight } from "@phosphor-icons/react";
import { Fold } from "@/components/ui/Fold";
import { cn } from "@/lib/utils";

/** One honest line about where data goes, with the whole note under it. The
 *  line must stay true against the note it summarises. */
export function FullNote({ line, children }: { line: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    // Its own clicks: reading a note never picks the card around it.
    <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
      <p data-selectable className="text-xs/relaxed font-medium text-foreground">
        {line}{" "}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="ml-1 inline-flex cursor-pointer items-center gap-0.5 rounded-sm align-baseline font-normal text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <CaretRight size={11} aria-hidden className={cn("transition-transform will-change-transform", open && "rotate-90")} />
          Full note
        </button>
      </p>
      <Fold open={open} className="pt-1.5">
        <div id={id}>{children}</div>
      </Fold>
    </div>
  );
}
