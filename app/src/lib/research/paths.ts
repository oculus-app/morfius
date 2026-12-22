/**
 * Where a research topic lives and how the Research pages are addressed. A
 * topic is a folder of the student's own at the library's top,
 * `Research/<Topic>/`, so Drive lists it, its PDFs are parsed and embedded
 * like any upload, and a chat agent may write in it (docs/research.md).
 */

/** The top-level folder holding every topic. */
export const RESEARCH_DIR = "Research";

/** The files of one topic the Research page reads. */
export const TOPIC_FILES = {
  brief: "brief.md",
  sources: "sources.md",
  matrix: "matrix.md",
  gaps: "gaps.md",
  review: "review.md",
  log: "log.md",
  results: "results.md",
  supervision: "supervision.md",
  bib: "references.bib",
} as const;
/** Folders the student fills are capitalised; the agent's are not. */
export const SOURCES_DIR = "Sources";
export const PROJECT_DIR = "Project";
export const DRAFTS_DIR = "Drafts";
export const NOTES_DIR = "notes";
export const MEETINGS_DIR = "meetings";

export const RESEARCH_HREF = "/research";

/** A topic's folder, data-dir-relative. */
export const topicRel = (name: string) => `${RESEARCH_DIR}/${name}`;

/** A file or folder inside a topic. */
export const topicPath = (name: string, inner: string) => `${topicRel(name)}/${inner}`;

/** A topic's page. The folder name is the title, so it is the tab's too. */
export function topicHref(name: string): string {
  return `${RESEARCH_HREF}/${encodeURIComponent(name)}`;
}

/** The topic a Research path names, or null for the index. */
export function parseTopicRoute(pathname: string): string | null {
  const m = /^\/research\/([^/]+)/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

/** Characters a folder name may not hold on any platform, and a leading dot
 *  (a hidden name the agent zone refuses). */
const BAD_NAME = /[\\/:*?"<>|\u0000-\u001f]/g;

/** The folder name for a typed title: trimmed, unsafe characters dropped,
 *  inner runs of spaces folded. Empty when nothing usable is left. */
export function topicFolderName(title: string): string {
  return title.replace(BAD_NAME, "").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 80).trim();
}
