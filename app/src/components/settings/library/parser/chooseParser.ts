import { invoke } from "@tauri-apps/api/core";
import { sweepNow } from "@/hooks/sync/useQualitySweep";
import { useParseStore } from "@/stores/sync/parseStore";
import type { ParseSettings } from "./types";

/**
 * Save the student's parser (`cloud` or `local`) — the only way one is ever
 * set, since nothing parses before (docs/parsing.md). Files held for want of
 * a choice are let through at once and the sweep runs now. Shared by Settings →
 * Parsing and onboarding's Library step.
 */
export async function chooseParser(engine: string): Promise<ParseSettings> {
  const next = await invoke<ParseSettings>("parse_set_engine", { engine });
  useParseStore.getState().parserChosen();
  sweepNow();
  return next;
}
