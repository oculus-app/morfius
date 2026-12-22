import { describeIssue, type CitationIssue } from "./citations";

/**
 * What the chat box holds when the student asks the supervisor or the writing
 * tools for something. Each names its procedure in words the
 * `morfius-research` skill (`supervisor.md`) matches; the topic's folder or a
 * draft is a backticked path the composer draws as a mention.
 */

const at = (folder: string) => `\`${folder}/\``;

/** There is no `supervision.md` yet. */
export const startSupervisionPrompt = (folder: string) =>
  `Be my research supervisor for ${at(folder)}. Read the brief and everything in Project/, ask me where I am and what's due, then start supervision.md: a focus, milestones, first actions and the risks you see.`;

export const checkInPrompt = (folder: string) =>
  `Check-in for ${at(folder)}. Read supervision.md, the brief and what's new in Project/ and the topic since the last check-in, ask me how it went, then give me your feedback and update supervision.md.`;

export const nextStepPrompt = (folder: string) =>
  `What should I work on next in ${at(folder)}? Answer from supervision.md, the brief and Project/: one next step, why it comes first, and what done looks like. No full check-in.`;

export const critiquePrompt = (folder: string) =>
  `Critique the method of my project in ${at(folder)} as a tough reviewer would: read Project/ and the brief, go through the threats to validity, and put what you find in the risks in supervision.md.`;

export const meetingPrompt = (folder: string) =>
  `Prepare a brief for my next meeting with my supervisor about ${at(folder)}: progress since the last meeting, results with where each number comes from, decisions I need from them, and my questions. Write it to meetings/.`;

export const reviewDraftPrompt = (draft: string) =>
  `Review my draft \`${draft}\` as my supervisor: argument and structure first, then evidence and citations, claims against the results, missing related work, then clarity. Most important first, and don't edit the draft.`;

export const supportPrompt = (draft: string) =>
  `Find citations for the claims in \`${draft}\` that have none or a weak one. Use the topic's verified sources first and search only for what they don't cover. For each: the sentence, the citation with its page, and why it supports the claim. Don't edit the draft.`;

export const numbersPrompt = (draft: string) =>
  `Check every number in \`${draft}\` against the files in the topic's Project/ folder: say where each comes from, and list any you can't trace or that disagree.`;

export const fixCitationsPrompt = (draft: string, issues: readonly CitationIssue[]) =>
  `Fix the citation problems in \`${draft}\`:\n${issues.map((i) => `- ${describeIssue(i)}`).join("\n")}\nVerify or find the right sources and add their BibTeX to references.bib. Ask me before changing the draft's text.`;

export const bibPrompt = (folder: string) =>
  `Build references.bib for ${at(folder)}: a BibTeX entry for every verified source in the sources table, keyed by its Key, taken from DBLP or the DOI.`;

export const addPapersPrompt = (folder: string, links: string) =>
  `Add these papers to the sources table of ${at(folder)} as candidates, with Found via "added by me". Resolve and verify each one, and fetch its PDF if it's open access:\n${links.trim()}`;

export const radarPrompt = (folder: string) =>
  `Check for new papers for ${at(folder)}: re-run the searches in log.md for work published since the last check, add what's new as candidates with Found via "radar", and log the check.`;
