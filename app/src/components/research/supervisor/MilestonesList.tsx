import { dueLabel } from "@/lib/format/dueLabel";
import { today } from "@/lib/research/brief";
import { daysBetween, endOfDay, nextMilestone, relativeDays, type Milestone } from "@/lib/research/supervision";
import { cn } from "@/lib/utils";

/** Milestones by date, the next open one tinted with how far off it is;
 *  each state is a word beside it. */
export function MilestonesList({ milestones }: { milestones: readonly Milestone[] }) {
  if (milestones.length === 0) {
    return (
      <p className="text-[12.5px] text-muted-foreground">
        No milestones yet. Tell your supervisor your deadlines at the next check-in.
      </p>
    );
  }
  const next = nextMilestone(milestones);
  const now = today();
  const sorted = [...milestones].sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  return (
    <ol aria-label="Milestones" className="space-y-0.5">
      {sorted.map((m, i) => {
        const ms = endOfDay(m.due);
        const label = ms == null ? null : dueLabel(ms, new Date(), { time: false });
        const isNext = m === next;
        const overdue = m.status === "open" && label?.tone === "overdue";
        const days = daysBetween(now, m.due);
        const word =
          m.status === "done" ? "Done"
          : m.status === "dropped" ? "Dropped"
          : overdue ? "Overdue"
          : isNext && days != null ? relativeDays(days)
          : "";
        return (
          <li
            key={`${i}:${m.title}`}
            aria-current={isNext ? "step" : undefined}
            className={cn("flex items-baseline gap-3 rounded-lg px-2 py-1.5", isNext && "bg-brand-muted/50")}
          >
            <span className="w-[84px] shrink-0 text-[12px] tabular-nums text-muted-foreground">{label?.text ?? "No date"}</span>
            <span
              data-selectable
              className={cn("min-w-0 flex-1 text-[13px] leading-snug", m.status === "open" ? "text-foreground" : "text-muted-foreground line-through")}
            >
              {m.title}
            </span>
            {word && (
              <span className={cn("shrink-0 text-[11.5px]", overdue ? "text-destructive" : isNext ? "text-brand" : "text-muted-foreground")}>
                {word}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
