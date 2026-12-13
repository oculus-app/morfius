import { ArrowSquareOut } from "@phosphor-icons/react";
import { leavesMorfius } from "@/lib/files/kinds";
import { cn } from "@/lib/utils";

/** What the marker means, as its title and its accessible name. */
export const LEAVES_MORFIUS = "Opens outside Morfius";

/**
 * The ↗ after a file's name in a list, a card or a chip: opening it ends on
 * the no-viewer page, whose button hands it to another app, so the student
 * can tell before the click. Decided from the kind alone (`leavesMorfius`);
 * see docs/ui.md, "A file that opens outside Morfius is marked".
 */
export function LeavesMorfius({ name, className }: { name: string; className?: string }) {
  return leavesMorfius(name) ? <LeavesMorfiusMark className={className} /> : null;
}

/** The marker itself, for a row whose every open leaves the app (a download
 *  saved outside the library). */
export function LeavesMorfiusMark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label={LEAVES_MORFIUS}
      title={LEAVES_MORFIUS}
      className={cn("inline-flex shrink-0 text-muted-foreground", className)}
    >
      <ArrowSquareOut size={12} aria-hidden />
    </span>
  );
}
