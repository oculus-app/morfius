/** The words for whether a file can be chatted about, shared by the reader,
 *  the folder list and the sync list. */
export const STATUS_WORDS = {
  ready: "Ready for chat",
  notReady: "Not ready for chat",
  reading: "Reading text…",
  unreadable: "Couldn't read this file",
} as const;

/** A status word with what it waits on: "Not ready for chat · paused". */
export function withReason(word: string, reason?: string | false): string {
  return reason ? `${word} · ${reason}` : word;
}
