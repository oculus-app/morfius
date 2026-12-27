import { noRowYet } from "@/lib/harness";
import { useHarnessStore } from "@/stores/chat/harnessStore";

/** A turn is running on the thread and nothing of its reply is on screen: no
 *  row, no streaming text, no thought. A boolean, so a subscriber renders
 *  twice a turn and never per token. */
export function useAwaitingReply(threadId: number | null): boolean {
  return useHarnessStore((s) => {
    if (threadId == null) return false;
    const live = s.live[threadId];
    if (!live?.running || live.streaming || live.thinking) return false;
    return noRowYet(s.items[threadId] ?? []);
  });
}
