import { CheckCircle, Circle, CircleHalf } from "@phosphor-icons/react";

import type { StageId, StageInfo, StageState } from "@/lib/research/stages";
import { cn } from "@/lib/utils";

const STATE_ICON = { done: CheckCircle, started: CircleHalf, todo: Circle } as const;
const STATE_WORD: Record<StageState, string> = { done: "Done", started: "Under way", todo: "Not started" };

/**
 * The six stages as an ordered list of buttons, each starting a chat for its
 * stage. Its state is an icon and a word (never colour alone); the next stage
 * to do is ringed. Two columns on a narrow pane, three, then six across.
 */
export function StageTracker({
  stages,
  next,
  onStart,
}: {
  stages: readonly StageInfo[];
  next: StageId | null;
  onStart: (stage: StageId) => void;
}) {
  return (
    <ol aria-label="Research stages" className="grid grid-cols-2 gap-2 @lg/topic:grid-cols-3 @4xl/topic:grid-cols-6">
      {stages.map((s, i) => {
        const Icon = STATE_ICON[s.state];
        const isNext = s.id === next;
        return (
          <li key={s.id} className="flex">
            <button
              type="button"
              onClick={() => onStart(s.id)}
              aria-label={`${i + 1}. ${s.label}: ${STATE_WORD[s.state]}. ${s.blurb}. Start in a chat`}
              className={cn(
                "flex min-h-11 w-full flex-col gap-1 rounded-xl border px-3 py-2.5 text-left outline-none transition-colors",
                "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 hover:bg-accent/60",
                isNext ? "border-brand/50 bg-brand-muted/50" : "border-border bg-card",
              )}
            >
              <span className="flex items-center gap-1.5">
                <Icon
                  size={15}
                  weight={s.state === "done" ? "fill" : "regular"}
                  className={cn("shrink-0", s.state === "todo" ? "text-muted-foreground" : "text-brand")}
                  aria-hidden
                />
                <span className="text-[11px] tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="truncate text-[13px] font-medium text-foreground">{s.label}</span>
              </span>
              <span className="line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">
                {s.detail ?? s.blurb}
              </span>
              <span className={cn("text-[11px]", s.state === "todo" ? "text-muted-foreground" : "text-brand")}>
                {isNext ? "Next" : STATE_WORD[s.state]}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
