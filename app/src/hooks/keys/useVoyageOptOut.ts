import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { embedReady } from "@/lib/pipeline/retrieval";
import { useIndexStore } from "@/stores/sync/indexStore";

/** Save or take back the student's confirmation that they opted out of
 *  Voyage's training use, and hand back what Rust answered. The index store
 *  is re-asked, since readiness depends on it. */
export async function setVoyageOptOut<T>(confirmed: boolean): Promise<T> {
  const next = await invoke<T>("embed_set_voyage_opt_out", { confirmed });
  void embedReady().then((ready) => useIndexStore.getState().setReady(ready));
  return next;
}

/**
 * The confirmation for a caller that holds no `embed_settings` copy
 * (onboarding's Voyage row). `confirmed` is null until Rust answers.
 */
export function useVoyageOptOut() {
  const [confirmed, setConfirmed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    invoke<{ voyage_opt_out_confirmed: boolean }>("embed_settings")
      .then((settings) => {
        if (!cancelled) setConfirmed(settings.voyage_opt_out_confirmed);
      })
      .catch((cause) => {
        console.error("embed settings failed", cause);
        if (!cancelled) setError("Could not read whether you confirmed this.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const change = useCallback(async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const saved = await setVoyageOptOut<{ voyage_opt_out_confirmed: boolean }>(next);
      setConfirmed(saved.voyage_opt_out_confirmed);
    } catch (cause) {
      console.error("voyage opt-out change failed", cause);
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  return { confirmed, busy, error, change };
}
