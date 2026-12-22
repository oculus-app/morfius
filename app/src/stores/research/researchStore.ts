import { create } from "zustand";

import { listTopics, type TopicSummary } from "@/lib/research/topics";

interface ResearchState {
  topics: TopicSummary[];
  loaded: boolean;
  error: string | null;
  /** Reads `Research/` again; calls while one runs share it. */
  reload: () => Promise<void>;
}

let inFlight: Promise<void> | null = null;

/** The topics the nav column and the index both list, read from disk. */
export const useResearchStore = create<ResearchState>((set) => ({
  topics: [],
  loaded: false,
  error: null,
  reload: () => {
    inFlight ??= listTopics()
      .then((topics) => set({ topics, loaded: true, error: null }))
      .catch((e) => set({ loaded: true, error: e instanceof Error ? e.message : String(e) }))
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  },
}));
