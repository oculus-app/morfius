import type { HarnessItem } from "./types";

/** Rows that head a turn: nothing of the reply is on screen after one. */
const HEADS = new Set<HarnessItem["kind"]>(["user", "continuation", "unprompted"]);
/** Rows that can land beside a question without being any of its reply. */
const ASIDE = new Set<HarnessItem["kind"]>(["steer", "session_notice", "session_restarted"]);

/** Whether the latest turn has drawn no row of its own yet: no step, reply,
 *  request or error follows its question. False for a thread not loaded. */
export function noRowYet(items: HarnessItem[]): boolean {
  for (let i = items.length - 1; i >= 0; i--) {
    if (!ASIDE.has(items[i].kind)) return HEADS.has(items[i].kind);
  }
  return false;
}
