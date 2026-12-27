import { useSyncExternalStore } from "react";
import { useTabActive } from "@/components/tabs/TabContext";

const REDUCED = "(prefers-reduced-motion: reduce)";
const media = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(REDUCED) : null);

function watchReduced(onChange: () => void): () => void {
  const query = media();
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

function watchVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** What a looping effect asks before it runs: `shown` (the front tab of a
 *  visible window) and `reduced` (motion turned down, so draw it still). */
export function useMotionGate(): { shown: boolean; reduced: boolean } {
  const tabActive = useTabActive();
  const visible = useSyncExternalStore(watchVisibility, () => document.visibilityState !== "hidden", () => true);
  const reduced = useSyncExternalStore(watchReduced, () => media()?.matches ?? false, () => false);
  return { shown: tabActive && visible, reduced };
}
