import { useEffect, useState } from "react";
import { ThinkingOrb } from "thinking-orbs";
import { useIsDark } from "@/hooks/ui/useIsDark";
import { useMotionGate } from "@/hooks/ui/useMotionGate";
import { useBeamStore } from "@/stores/chat/beamStore";

/** How long a turn waits with nothing to show before the orb appears. */
export const ORB_AFTER_MS = 2000;

/** The sign beside "Working for Ns" once a wait has run on. Its caller draws
 *  it only while nothing of the reply is shown, so it leaves with the first
 *  step or word. Still while the composer's beam runs, while its tab or the
 *  window is hidden, and under reduced motion (the library's own). */
export function WaitingOrb({ threadId, since }: { threadId: number; since: number | null }) {
  // Held per wait, so another thread's or run's starts its own two seconds.
  const wait = `${threadId}:${since}`;
  const [dueFor, setDueFor] = useState<string | null>(null);
  const due = dueFor === wait;
  useEffect(() => {
    const left = since == null ? ORB_AFTER_MS : Math.max(0, since + ORB_AFTER_MS - Date.now());
    const timer = setTimeout(() => setDueFor(wait), left);
    return () => clearTimeout(timer);
  }, [since, wait]);
  const dark = useIsDark();
  const { shown } = useMotionGate();
  const beaming = useBeamStore((s) => (s.running[threadId] ?? 0) > 0);
  if (!due) return null;
  return (
    <ThinkingOrb
      state="breathing"
      size={20}
      theme={dark ? "dark" : "light"}
      paused={beaming || !shown}
      aria-hidden
      data-waiting-orb={beaming || !shown ? "still" : "moving"}
      className="shrink-0"
    />
  );
}
