import { useId, useState } from "react";
import { WarningCircle } from "@phosphor-icons/react";

import { Checkbox } from "@/components/ui/checkbox";
import { dueLabel } from "@/lib/format/dueLabel";
import { endOfDay, type Action } from "@/lib/research/supervision";
import { cn } from "@/lib/utils";

/**
 * The actions agreed at check-ins: open ones with their due dates (overdue
 * said in words, not colour alone), done ones folded under a toggle. Ticking
 * one writes its box in `supervision.md`.
 */
export function ActionsList({
  actions,
  pending,
  onToggle,
}: {
  actions: readonly Action[];
  /** The line of the action being written. */
  pending: number | null;
  onToggle: (action: Action, done: boolean) => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const open = actions.filter((a) => !a.done);
  const done = actions.filter((a) => a.done);

  return (
    <div className="space-y-2">
      {open.length === 0 ? (
        <p className="text-[12.5px] text-muted-foreground">
          {done.length ? "Everything agreed is done. Check in to set the next actions." : "No actions yet. Your supervisor agrees them with you at a check-in."}
        </p>
      ) : (
        <ul aria-label="Open actions" className="divide-y divide-border/60">
          {open.map((a) => (
            <ActionItem key={`${a.line}:${a.text}`} action={a} busy={pending === a.line} onToggle={onToggle} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={showDone}
            onClick={() => setShowDone((v) => !v)}
            className="-ml-1 rounded-md px-1 py-0.5 text-[12px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/25"
          >
            {showDone ? "Hide done" : `Show done (${done.length})`}
          </button>
          {showDone && (
            <ul aria-label="Done actions" className="mt-1 divide-y divide-border/60">
              {done.map((a) => (
                <ActionItem key={`${a.line}:${a.text}`} action={a} busy={pending === a.line} onToggle={onToggle} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ActionItem({ action, busy, onToggle }: { action: Action; busy: boolean; onToggle: (a: Action, done: boolean) => void }) {
  const id = useId();
  const due = action.due ? endOfDay(action.due) : null;
  const label = due == null ? null : dueLabel(due, new Date(), { time: false });
  const overdue = !action.done && label?.tone === "overdue";
  return (
    <li className="flex items-start gap-2.5 py-2">
      <Checkbox
        id={id}
        checked={action.done}
        disabled={busy}
        onCheckedChange={(v) => onToggle(action, v === true)}
        className="mt-[3px]"
      />
      <label
        htmlFor={id}
        className={cn(
          "min-w-0 flex-1 cursor-pointer text-[13px] leading-snug",
          action.done ? "text-muted-foreground line-through" : "text-foreground",
          busy && "opacity-60",
        )}
      >
        <span data-selectable>{action.text}</span>
        {label && (
          <span
            className={cn(
              "ml-2 inline-flex items-center gap-1 whitespace-nowrap text-[12px] no-underline",
              overdue ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {overdue && <WarningCircle size={12} weight="bold" aria-hidden />}
            {overdue ? `Overdue, was due ${label.text}` : `Due ${label.text}`}
          </span>
        )}
      </label>
    </li>
  );
}
