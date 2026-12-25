import { messageAt, parseErrorMeta } from "./meta";
import type { Provider } from "./providers";
import type { HarnessItem, HarnessRun } from "./types";

const HEADS = new Set<HarnessItem["kind"]>(["user", "continuation", "unprompted"]);

export interface TurnFailure {
  /** A plain sentence that is true of what happened. */
  title: "Usage limit reached" | "The answer was cut off" | "No answer came back" | "Something went wrong";
  /** The question Try again sends once more; null where asking it again would
   *  drop later turns or a finished answer. */
  question: HarnessItem | null;
}

/** Whether a question can be sent once more as it was: a lecture question
 *  only while its moment is kept with its run. */
export function canAskAgain(question: HarnessItem, runs: Record<number, HarnessRun> | undefined): boolean {
  if (messageAt(question) == null) return true;
  return question.run_id != null && !runs?.[question.run_id]?.moment_lost;
}

/**
 * What an error row's card says. Only a failed run lost its answer: "cut off"
 * with words of a reply before the error, "No answer" without any. A reply
 * that only repeats the error is not one (`errorEcho` in the timeline's rows).
 * A run that went on, or one nothing is known of, just had something go wrong.
 */
export function turnFailure(
  items: HarnessItem[],
  runs: Record<number, HarnessRun> | undefined,
  errorId: number,
): TurnFailure {
  const at = items.findIndex((i) => i.id === errorId);
  if (at < 0) return { title: "Something went wrong", question: null };
  const error = items[at];
  const run = error.run_id == null ? undefined : runs?.[error.run_id];
  let start = at - 1;
  while (start >= 0 && !HEADS.has(items[start].kind)) start--;
  const words = (error.content ?? "").trim();
  const replied = items.slice(start + 1, at).some((i) => {
    const text = i.kind === "assistant" ? (i.content ?? "").trim() : "";
    return !!text && text !== words;
  });
  const failed = run?.status === "failed";
  const title = parseErrorMeta(error).limit ? "Usage limit reached" : !failed ? "Something went wrong" : replied ? "The answer was cut off" : "No answer came back";
  const latest = items.slice(at + 1).every((i) => !HEADS.has(i.kind) && i.kind !== "error");
  const head = start >= 0 ? items[start] : null;
  const question = latest && head?.kind === "user" && (failed || error.run_id == null) && canAskAgain(head, runs) ? head : null;
  return { title, question };
}

/** The latest turn's question, when the student asked one: what a usage
 *  limit's Retry sends again. */
export function latestQuestion(items: HarnessItem[]): HarnessItem | null {
  for (let i = items.length - 1; i >= 0; i--) {
    if (HEADS.has(items[i].kind)) return items[i].kind === "user" ? items[i] : null;
  }
  return null;
}

/** Whether the latest turn drew `provider`'s sign-in card, so the composer
 *  need not say it again. */
export function signInCardShown(items: HarnessItem[], provider: Provider): boolean {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (HEADS.has(item.kind)) return false;
    if (item.kind === "error" && parseErrorMeta(item).auth === provider) return true;
  }
  return false;
}
