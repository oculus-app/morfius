import { useSyncExternalStore } from "react";
import { isDark, subscribeDark } from "@/lib/ui/themes/observe";

/** The applied mode, for an effect that paints its own colours: the app's
 *  mode can differ from the system's. */
export function useIsDark(): boolean {
  return useSyncExternalStore(subscribeDark, isDark, () => false);
}
