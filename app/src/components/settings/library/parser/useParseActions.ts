import { useState, type Dispatch, type SetStateAction } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ParseSettings } from "./types";

interface ParseActionsInput {
  settings: ParseSettings | null;
  applySettings: (next: ParseSettings) => void;
  setError: Dispatch<SetStateAction<string | null>>;
}

/** The engine switch: the one write on this page that is neither the MinerU
 *  token (`useMineruKey`'s) nor the address (`useEngineUrl`'s). */
export function useParseActions({
  settings,
  applySettings,
  setError,
}: ParseActionsInput) {
  const [switching, setSwitching] = useState(false);

  const choose = async (engine: string) => {
    if (!settings || engine === settings.engine) return;
    setSwitching(true);
    setError(null);
    try {
      applySettings(await invoke<ParseSettings>("parse_set_engine", { engine }));
    } catch (cause) {
      console.error("parse engine change failed", cause);
      setError(String(cause));
    } finally {
      setSwitching(false);
    }
  };

  return {
    switching,
    choose,
  };
}
