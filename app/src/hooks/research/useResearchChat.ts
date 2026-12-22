import { useCallback } from "react";

import { chatHref } from "@/lib/harness";
import { openBeside } from "@/lib/shell/tabRouters";
import { newChatKey, useDraftStore } from "@/stores/chat/draftStore";

/** The skill a research chat starts with, as the composer stores a chip. */
const SKILL_CHIP = "/morfius-research ";

/**
 * Opens a new General chat beside the page holding the `morfius-research`
 * chip and `prompt`, unsent: the student reads it, edits it and sends. Beside,
 * so the topic page stays in view and shows what the agent writes as it goes.
 */
export function useResearchChat() {
  return useCallback((prompt: string) => {
    const drafts = useDraftStore.getState();
    const draft = drafts.openNewChat();
    drafts.setDraft(newChatKey(draft), SKILL_CHIP + prompt);
    openBeside(chatHref(null, null, { draft, subject: "general" }));
  }, []);
}
