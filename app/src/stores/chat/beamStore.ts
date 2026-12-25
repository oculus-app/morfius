import { create } from "zustand";

/** How many composers are running their beam, per thread: the thread's
 *  waiting orb holds still while one does, so one thing moves. */
export const useBeamStore = create<{
  running: Record<number, number>;
  /** Counts a beam in; the returned function counts it out. */
  start: (threadId: number) => () => void;
}>((set) => ({
  running: {},
  start: (threadId) => {
    const add = (by: number) =>
      set((s) => ({ running: { ...s.running, [threadId]: (s.running[threadId] ?? 0) + by } }));
    add(1);
    return () => add(-1);
  },
}));
