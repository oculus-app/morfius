import { memo, useState } from "react";
import { ArrowClockwise, CaretRight, WarningCircle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { CodeText } from "@/components/markdown/MdComponents";
import { turnFailure, type HarnessItem } from "@/lib/harness";
import { useRunCommand } from "@/components/harness/composer/useRunCommand";
import { useHarnessStore } from "@/stores/chat/harnessStore";
import { cn } from "@/lib/utils";
import { useRewinds } from "./Messages";
import type { QuestionActions } from "./types";

/** An error row, where the answer would be: what happened in plain words, Try
 *  again for the latest question, and the CLI's own words under Details. */
export const FailedCard = memo(function FailedCard({
  item,
  actions,
}: {
  item: HarnessItem;
  actions?: QuestionActions;
}) {
  // Two selectors, so each returns a value the store already holds.
  const title = useHarnessStore((s) => turnFailure(s.items[item.thread_id] ?? [], s.runs[item.thread_id], item.id).title);
  const question = useHarnessStore((s) => turnFailure(s.items[item.thread_id] ?? [], s.runs[item.thread_id], item.id).question);
  const busy = useHarnessStore((s) => s.live[item.thread_id]?.running ?? false);
  const rewinds = useRewinds(question ?? undefined);
  const retry = question && rewinds && !busy ? actions?.retry : undefined;
  const { run, pending, error } = useRunCommand();
  // Stays off once sent: the row goes when the rewind lands.
  const [sent, setSent] = useState(false);
  const [open, setOpen] = useState(false);
  const tryAgain = () => {
    if (!retry || !question || sent) return;
    void run(async () => {
      await retry(question.id, question.content ?? "");
      setSent(true);
    });
  };
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2.5">
      <div className="flex items-center gap-2.5">
        <WarningCircle size={14} className="shrink-0 text-destructive" aria-hidden />
        <div role="status" className="min-w-0 flex-1 text-xs text-destructive">{title}</div>
        {retry && (
          <Button size="xs" className="shrink-0 will-change-[opacity]" disabled={pending || sent} onClick={tryAgain}>
            <ArrowClockwise aria-hidden />
            Try again
          </Button>
        )}
      </div>
      {error && <p className="mt-1 pl-6 text-[11px] text-destructive">Couldn't try again: {error}</p>}
      {item.content && (
        <Collapsible open={open} onOpenChange={setOpen} className="pl-6">
          <CollapsibleTrigger className="mt-1 flex cursor-pointer items-center gap-1 text-[11.5px] text-muted-foreground transition-colors hover:text-foreground">
            <CaretRight size={11} className={cn("transition-transform will-change-transform", open && "rotate-90")} aria-hidden />
            Details
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-1.5">
            <div data-selectable className="max-h-48 overflow-y-auto rounded-lg bg-surface px-3 py-2">
              <CodeText className="text-muted-foreground">{item.content}</CodeText>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
});
