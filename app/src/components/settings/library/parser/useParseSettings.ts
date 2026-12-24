import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ParseSettings } from "./types";

/** The parser settings. The saved-token check is `useMineruKey`'s. */
export function useParseSettings() {
  const [settings, setSettings] = useState<ParseSettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applySettings = useCallback((next: ParseSettings) => setSettings(next), []);

  useEffect(() => {
    let cancelled = false;

    invoke<ParseSettings>("parse_settings")
      .then((next) => {
        if (cancelled) return;
        applySettings(next);
        setError(null);
      })
      .catch((cause) => {
        console.error("parse settings failed", cause);
        if (cancelled) return;
        setError("Could not read the parser settings.");
      });

    return () => {
      cancelled = true;
    };
  }, [applySettings]);

  return {
    settings,
    setSettings,
    applySettings,
    error,
    setError,
  };
}
