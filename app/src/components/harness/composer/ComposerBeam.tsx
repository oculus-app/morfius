import { useEffect, useState } from "react";
import { BorderBeam } from "border-beam";
import { useAwaitingReply } from "@/hooks/agents/useAwaitingReply";
import { useIsDark } from "@/hooks/ui/useIsDark";
import { useMotionGate } from "@/hooks/ui/useMotionGate";
import { useBeamStore } from "@/stores/chat/beamStore";

/** A little past the library's 0.5 s fade, for a fade that never reports. */
export const BEAM_FADE_MS = 700;

/**
 * The light round the composer from send until the reply's first content,
 * then a fade. An overlay beside the box, never around it: the library clips
 * what it wraps, which would cut the focus ring, and wrapping the editor
 * would remount it. Subscribes itself, so the composer never re-renders for
 * it. Unmounted in a hidden tab or window; under reduced motion a still tint.
 */
export function ComposerBeam({ threadId, radius }: { threadId: number | null; radius: number }) {
  const awaiting = useAwaitingReply(threadId);
  const { shown, reduced } = useMotionGate();
  if (threadId == null || !shown) return null;
  if (reduced) {
    return awaiting ? (
      <span
        aria-hidden
        data-composer-beam="still"
        className="pointer-events-none absolute -inset-px border border-brand/50"
        style={{ borderRadius: radius }}
      />
    ) : null;
  }
  return <Beam key={threadId} threadId={threadId} awaiting={awaiting} radius={radius} />;
}

function Beam({ threadId, awaiting, radius }: { threadId: number; awaiting: boolean; radius: number }) {
  const dark = useIsDark();
  const [mounted, setMounted] = useState(awaiting);
  if (awaiting && !mounted) setMounted(true);
  useEffect(() => {
    if (!awaiting) return;
    return useBeamStore.getState().start(threadId);
  }, [awaiting, threadId]);
  useEffect(() => {
    if (awaiting || !mounted) return;
    const timer = setTimeout(() => setMounted(false), BEAM_FADE_MS);
    return () => clearTimeout(timer);
  }, [awaiting, mounted]);
  if (!mounted) return null;
  return (
    <div aria-hidden data-composer-beam={awaiting ? "running" : "fading"} className="pointer-events-none absolute -inset-px">
      <BorderBeam
        active={awaiting}
        onDeactivate={() => setMounted(false)}
        colorVariant="ocean"
        theme={dark ? "dark" : "light"}
        strength={0.7}
        borderRadius={radius}
        className="size-full"
      >
        <div className="size-full" />
      </BorderBeam>
    </div>
  );
}
