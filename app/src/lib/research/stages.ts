import type { TopicKind } from "./brief";
import type { LedgerCounts } from "./ledger";

/**
 * The six stages of a research topic, as `morfius-research` runs them, and
 * how far a topic is through each — read from its files, never stored, so an
 * agent's or the student's edit moves the tracker with no bookkeeping.
 */

export type StageId = "scope" | "search" | "screen" | "read" | "synthesize" | "write";

export type StageState = "done" | "started" | "todo";

export interface StageInfo {
  id: StageId;
  label: string;
  /** What the stage does, one line. */
  blurb: string;
  state: StageState;
  /** Progress in words, e.g. "12 candidates" — null when there is nothing to count. */
  detail: string | null;
}

/** What the page knows about a topic's files. */
export interface TopicFacts {
  /** `brief.md` has text under its headings beyond what the app wrote. */
  briefFilled: boolean;
  counts: LedgerCounts;
  hasLog: boolean;
  notes: number;
  hasMatrix: boolean;
  hasGaps: boolean;
  hasReview: boolean;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function topicStages(f: TopicFacts): StageInfo[] {
  const c = f.counts;
  const screened = c.included + c.excluded;
  return [
    {
      id: "scope",
      label: "Scope",
      blurb: "Sharpen the question, perspectives and criteria",
      state: f.briefFilled ? "done" : "todo",
      detail: f.briefFilled ? "Brief written" : null,
    },
    {
      id: "search",
      label: "Search",
      blurb: "Query databases, then follow citations",
      state: c.total >= 10 ? "done" : c.total > 0 || f.hasLog ? "started" : "todo",
      detail: c.total ? plural(c.total, "source") : null,
    },
    {
      id: "screen",
      label: "Screen",
      blurb: "Include or exclude against the criteria",
      state: c.total > 0 && c.candidate === 0 ? "done" : screened > 0 ? "started" : "todo",
      detail: c.total ? `${c.included} in · ${c.excluded} out · ${c.candidate} to screen` : null,
    },
    {
      id: "read",
      label: "Read",
      blurb: "Structured notes from each included paper",
      state: c.included > 0 && f.notes >= c.included ? "done" : f.notes > 0 ? "started" : "todo",
      detail: c.included ? `${f.notes}/${c.included} read` : f.notes ? plural(f.notes, "note") : null,
    },
    {
      id: "synthesize",
      label: "Synthesize",
      blurb: "Matrix, themes, contradictions and gaps",
      state: f.hasMatrix && f.hasGaps ? "done" : f.hasMatrix || f.hasGaps ? "started" : "todo",
      detail: f.hasMatrix || f.hasGaps ? [f.hasMatrix && "Matrix", f.hasGaps && "Gaps"].filter(Boolean).join(" · ") : null,
    },
    {
      id: "write",
      label: "Write",
      blurb: "A thematic review with checked citations",
      state: f.hasReview ? "started" : "todo",
      detail: f.hasReview ? "Draft written" : null,
    },
  ];
}

/** The stage to offer next: the first not done. */
export function nextStage(stages: readonly StageInfo[]): StageInfo | null {
  return stages.find((s) => s.state !== "done") ?? null;
}

/** What the chat box holds when the student starts a stage. The topic's
 *  folder is a backticked path, which the composer draws as a mention. A
 *  research project's review is its related work, set against the project. */
export function stagePrompt(stage: StageId, folder: string, kind?: TopicKind): string {
  const at = `\`${folder}/\``;
  switch (stage) {
    case "scope":
      return `Let's scope the research topic in ${at}. Read brief.md, ask me what you need to know, then fill in the brief: perspectives, search terms, inclusion and exclusion criteria.`;
    case "search":
      return `Search for papers for the topic in ${at}: run queries for each perspective in the brief across OpenAlex and Semantic Scholar, then snowball from the most relevant ones. Add what you find to sources.md as candidates, and log every search.`;
    case "screen":
      return `Screen the candidates in the sources table of ${at} against the brief's criteria. Write your suggestion and the criterion behind it in each row's Note, and tell me how many you'd include and exclude.`;
    case "read":
      return `Read the included papers in ${at}. Fetch open-access PDFs into Sources/, and write a reading note for each in notes/, with page numbers for every finding.`;
    case "synthesize":
      return `Synthesize the reading notes in ${at}: build matrix.md, then write the themes, the contradictions and the gaps (gaps.md).`;
    case "write":
      return kind === "research-project"
        ? `Draft the related work for my project in ${at} as review.md: organised by theme, set against my project in Project/, every claim cited, references only from verified sources.`
        : `Draft review.md for the topic in ${at}: organised by theme, every claim cited, references only from verified sources.`;
  }
}

/** A chat about the topic without a stage. */
export const askPrompt = (folder: string) => `About the research topic in \`${folder}/\`: `;

/** PDFs in `Sources/` that no row names yet. */
export const cataloguePrompt = (folder: string) =>
  `Some PDFs in \`${folder}/Sources/\` aren't in the sources table. Read each one's first page, identify it, verify it against Crossref or OpenAlex, rename it to its key and add its row.`;
