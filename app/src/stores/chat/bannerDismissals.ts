import { create } from "zustand";

/** Notices the student closed, by thread and notice id (`ThreadBanners`).
 *  In memory: a dismissal lasts the session, and a new run's notice has a
 *  new id, so it shows again. */
export const useBannerDismissals = create<{
  dismissed: Record<number, string[]>;
  dismiss: (threadId: number, id: string) => void;
  /** The limit notices on screen now, once per composer showing one. */
  showing: Record<number, string[]>;
  show: (threadId: number, id: string) => void;
  hide: (threadId: number, id: string) => void;
}>((set) => ({
  dismissed: {},
  showing: {},
  show: (threadId, id) =>
    set((s) => ({ showing: { ...s.showing, [threadId]: [...(s.showing[threadId] ?? []), id] } })),
  hide: (threadId, id) =>
    set((s) => {
      const list = [...(s.showing[threadId] ?? [])];
      const at = list.indexOf(id);
      if (at >= 0) list.splice(at, 1);
      return { showing: { ...s.showing, [threadId]: list } };
    }),
  dismiss: (threadId, id) =>
    set((s) => ({ dismissed: { ...s.dismissed, [threadId]: [...(s.dismissed[threadId] ?? []), id] } })),
}));
