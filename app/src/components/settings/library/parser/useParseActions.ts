import { useState, type Dispatch, type SetStateAction } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ParseSettings } from "./types";

interface ParseActionsInput {
  settings: ParseSettings | null;
  applySettings: (next: ParseSettings) => void;
  setError: Dispatch<SetStateAction<string | null>>;
}

/** The engine switch and certificate toggle: every write on this page but the
 *  MinerU token (`useMineruKey`'s) and the address (`useEngineUrl`'s). */
export function useParseActions({
  settings,
  applySettings,
  setError,
}: ParseActionsInput) {
  const [switching, setSwitching] = useState(false);

  const [savingCert, setSavingCert] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);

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

  const setAcceptExpired = async (accept: boolean) => {
    setSavingCert(true);
    setCertError(null);
    try {
      applySettings(
        await invoke<ParseSettings>("parse_set_accept_expired_result_cert", { accept }),
      );
    } catch (cause) {
      console.error("result certificate setting failed", cause);
      setCertError(String(cause));
    } finally {
      setSavingCert(false);
    }
  };

  return {
    switching,
    savingCert,
    certError,
    choose,
    setAcceptExpired,
  };
}
