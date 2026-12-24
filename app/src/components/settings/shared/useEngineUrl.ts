import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** What Rust says an address is before it is saved: `engine_url_review` in
 *  `app/src-tauri/src/providers/engine_url/mod.rs`. */
export interface UrlReview {
  url: string;
  /** `host` or `host:port` — what the dialog names and the save checks. */
  host: string;
  /** This computer: nothing leaves it, so nothing is asked. */
  loopback: boolean;
}

/** The fields of `ParseSettings` and `EmbedSettings` the address row reads. */
export interface UrlSettings {
  engine: string;
  base_url: string;
  default_base_url: string;
  overridden: boolean;
  url_unconfirmed: string | null;
  url_error: string | null;
}

interface Input<S extends UrlSettings> {
  /** Whose address this is; Rust's `parse_set_engine_url` or `embed_set_engine_url` saves it. */
  scope: "parse" | "embed";
  settings: S | null;
  onSaved: (next: S) => void;
}

/**
 * The engine address field and its confirmation. An address away from this
 * computer is saved only after the student has read its host in a dialog that
 * says the key and the files go there; Rust refuses the save otherwise, and no
 * agent has a way to this command.
 */
export function useEngineUrl<S extends UrlSettings>({ scope, settings, onSaved }: Input<S>) {
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<UrlReview | null>(null);

  // Rust owns the address in force: re-seed the field from every answer. An
  // address the settings row holds that nobody confirmed is shown so the
  // student can confirm or clear it.
  useEffect(() => {
    if (!settings) return;
    setDraft(settings.overridden ? settings.base_url : (settings.url_unconfirmed ?? ""));
  }, [settings?.engine, settings?.base_url, settings?.overridden, settings?.url_unconfirmed]);

  const commit = useCallback(
    async (url: string, confirmedHost: string | null) => {
      setSaving(true);
      setNote(null);
      try {
        onSaved(await invoke<S>(`${scope}_set_engine_url`, { url, confirmedHost }));
      } catch (cause) {
        console.error("engine address change failed", cause);
        setNote(String(cause));
      } finally {
        setSaving(false);
        setPending(null);
      }
    },
    [scope, onSaved],
  );

  const save = useCallback(async () => {
    const typed = draft.trim();
    setNote(null);
    if (!typed) {
      await commit("", null);
      return;
    }
    setSaving(true);
    try {
      const review = await invoke<UrlReview>("engine_url_review", { url: typed });
      if (review.loopback) {
        await commit(review.url, null);
        return;
      }
      setPending(review);
    } catch (cause) {
      setNote(String(cause));
    } finally {
      setSaving(false);
    }
  }, [draft, commit]);

  const confirm = useCallback(async () => {
    if (pending) await commit(pending.url, pending.host);
  }, [pending, commit]);

  return { draft, setDraft, note, saving, pending, save, confirm, cancel: () => setPending(null) };
}
