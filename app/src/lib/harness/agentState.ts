/** What an agent that cannot take a message says, and the one button under
 *  it: the same words in the chat, the model menu and Settings → Agents. */
export const AGENT_STATE = {
  signedOut: { line: "Sign in to keep chatting", action: "Sign in" },
  missing: { line: "Not installed", action: "Install" },
  noModels: { line: "No models available" },
} as const;
