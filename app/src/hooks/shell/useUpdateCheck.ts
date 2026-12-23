import { useEffect } from "react";
import { useUpdateStore } from "@/stores/shell/updateStore";

/** Seconds after launch before the quiet check, so it never competes with the
 *  window's first draw or the session restore. */
const LAUNCH_DELAY_MS = 5000;

/** The launch check for a newer Oculus: once, quietly, mounted in `AppLayout`.
 *  What it finds shows as a dot on Settings and Settings → About. */
export function useUpdateCheck() {
  useEffect(() => {
    const timer = window.setTimeout(() => void useUpdateStore.getState().check({ quiet: true }), LAUNCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
}
