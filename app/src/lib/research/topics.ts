import { invoke } from "@tauri-apps/api/core";

import { getFileByRelativePath } from "@/lib/db";
import { readCourseFile } from "@/lib/files/courseFiles";
import { fileKindOf } from "@/lib/files/kinds";
import { addUploads } from "@/lib/files/uploads";
import { TOP_LEVEL } from "@/lib/files/libraryLayout";
import { createFolder, parseDriveError } from "@/lib/drive/commands";
import { announceDriveChange, listFolder, type FileEntry } from "@/lib/drive/listing";
import { createDocument, saveDocument } from "@/lib/notes/documents";

import { briefText, parseBrief, today, type Brief } from "./brief";
import { checkDraft, parseBibKeys, type DraftCheck } from "./citations";
import {
  countLedger,
  EMPTY_LEDGER,
  parseLedger,
  withStatus,
  type Ledger,
  type LedgerCounts,
  type SourceRow,
  type SourceStatus,
} from "./ledger";
import {
  DRAFTS_DIR,
  MEETINGS_DIR,
  NOTES_DIR,
  PROJECT_DIR,
  RESEARCH_DIR,
  SOURCES_DIR,
  TOPIC_FILES,
  topicFolderName,
  topicPath,
  topicRel,
} from "./paths";
import type { TopicFacts } from "./stages";
import { parseSupervision, withActionDone, type Action, type Supervision } from "./supervision";

/**
 * Reading and making research topics. Everything is a file on disk read
 * through Drive's commands, so what the agent wrote mid-turn shows on the
 * next read; there is no table of topics.
 */

export interface TopicSummary {
  /** The folder's name, which is also its title. */
  name: string;
  brief: Brief;
  counts: LedgerCounts;
  /** null before the first check-in writes `supervision.md`. */
  supervision: Supervision | null;
  /** Unix milliseconds. */
  modified: number | null;
}

/** The text of a topic file, or null when it does not exist. */
async function readOptional(rel: string): Promise<string | null> {
  try {
    return await readCourseFile(rel);
  } catch {
    return null;
  }
}

/** Every topic, most recently changed first. No `Research/` folder is none. */
export async function listTopics(): Promise<TopicSummary[]> {
  let folders;
  try {
    folders = (await listFolder(RESEARCH_DIR)).folders;
  } catch (e) {
    if (parseDriveError(e).kind === "not_found") return [];
    throw e;
  }
  const topics = await Promise.all(
    folders.map(async (f): Promise<TopicSummary> => {
      const [brief, sources, supervision] = await Promise.all([
        readOptional(topicPath(f.name, TOPIC_FILES.brief)),
        readOptional(topicPath(f.name, TOPIC_FILES.sources)),
        readOptional(topicPath(f.name, TOPIC_FILES.supervision)),
      ]);
      return {
        name: f.name,
        brief: parseBrief(brief ?? ""),
        counts: countLedger(parseLedger(sources ?? "").rows),
        supervision: supervision == null ? null : parseSupervision(supervision),
        modified: f.modified,
      };
    }),
  );
  return topics.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
}

export interface Topic {
  name: string;
  brief: Brief;
  briefText: string | null;
  ledger: Ledger;
  sourcesText: string | null;
  /** PDFs and other files under `Sources/`. */
  sourceFiles: FileEntry[];
  /** Keys with a note, from `notes/<key>.md`. */
  noteKeys: Set<string>;
  /** Which output files exist. */
  outputs: Record<keyof typeof TOPIC_FILES, boolean>;
  facts: TopicFacts;
  /** null before the first check-in writes `supervision.md`. */
  supervision: Supervision | null;
  /** `review.md` first, then `Drafts/`, most recently edited first. */
  drafts: DraftInfo[];
  /** Entry keys in `references.bib`; null when there is no file. */
  bibKeys: Set<string> | null;
  /** The student's own project files, under `Project/`. */
  projectFiles: FileEntry[];
  /** Meeting briefs, `meetings/<date>.md`, newest first. */
  meetings: FileEntry[];
}

export interface DraftInfo {
  /** The file's name without `.md`. */
  title: string;
  /** Data-dir-relative. */
  path: string;
  modified: number | null;
  /** `review.md`, which the Write stage drafts. */
  isReview: boolean;
  check: DraftCheck;
}

const stem = (name: string) => name.replace(/\.[^.]+$/, "");

/** The headings `briefText` writes, so a brief only they fill reads unscoped. */
const SCAFFOLD_HEADINGS = /^##\s+(Question|What the student already knows)\s*$/;

/** Text under the brief's other headings: the scope has been written. */
function briefFilled(text: string | null): boolean {
  if (!text) return false;
  let counting = false;
  for (const line of text.split("\n")) {
    if (/^##\s/.test(line)) counting = !SCAFFOLD_HEADINGS.test(line);
    else if (counting && line.trim()) return true;
  }
  return false;
}

/** Everything the topic page shows, in one read of its folder. */
export async function loadTopic(name: string): Promise<Topic> {
  const listing = await listFolder(topicRel(name), true);
  const inner = (rel: string) => rel.slice(topicRel(name).length + 1);
  const files = listing.files.map((f) => ({ entry: f, inner: inner(f.relativePath) }));
  const has = (file: string) => files.some((f) => f.inner === file);
  const under = (dir: string) => files.filter((f) => f.inner.startsWith(`${dir}/`));
  const read = (file: string) => (has(file) ? readOptional(topicPath(name, file)) : Promise.resolve(null));
  const isMd = (f: { entry: FileEntry }) => f.entry.name.toLowerCase().endsWith(".md");
  const draftFiles = under(DRAFTS_DIR).filter(isMd);

  const [briefRaw, sourcesText, supervisionText, bibText, reviewText, ...draftTexts] = await Promise.all([
    read(TOPIC_FILES.brief),
    read(TOPIC_FILES.sources),
    read(TOPIC_FILES.supervision),
    read(TOPIC_FILES.bib),
    read(TOPIC_FILES.review),
    ...draftFiles.map((f) => readOptional(f.entry.relativePath)),
  ]);
  const ledger = parseLedger(sourcesText ?? "");
  const noteKeys = new Set(under(NOTES_DIR).filter(isMd).map((f) => stem(f.entry.name)));
  const outputs = Object.fromEntries(
    Object.entries(TOPIC_FILES).map(([k, file]) => [k, has(file)]),
  ) as Topic["outputs"];
  const counts = countLedger(ledger.rows);

  const bibKeys = bibText == null ? null : parseBibKeys(bibText);
  const context = { rows: new Map(ledger.rows.map((r) => [r.key, r])), bib: bibKeys, notes: noteKeys };
  const reviewEntry = files.find((f) => f.inner === TOPIC_FILES.review)?.entry;
  const drafts: DraftInfo[] = draftFiles
    .map((f, i) => ({
      title: stem(f.entry.name),
      path: f.entry.relativePath,
      modified: f.entry.modified,
      isReview: false,
      check: checkDraft(draftTexts[i] ?? "", context),
    }))
    .sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
  if (reviewEntry && reviewText != null) {
    drafts.unshift({
      title: "Literature review",
      path: reviewEntry.relativePath,
      modified: reviewEntry.modified,
      isReview: true,
      check: checkDraft(reviewText, context),
    });
  }

  return {
    name,
    brief: parseBrief(briefRaw ?? ""),
    briefText: briefRaw,
    ledger,
    sourcesText,
    sourceFiles: under(SOURCES_DIR).map((f) => f.entry),
    noteKeys,
    outputs,
    facts: {
      briefFilled: briefFilled(briefRaw),
      counts,
      hasLog: outputs.log,
      notes: noteKeys.size,
      hasMatrix: outputs.matrix,
      hasGaps: outputs.gaps,
      hasReview: outputs.review,
    },
    supervision: supervisionText == null ? null : parseSupervision(supervisionText),
    drafts,
    bibKeys,
    projectFiles: under(PROJECT_DIR)
      .map((f) => f.entry)
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath)),
    meetings: under(MEETINGS_DIR)
      .filter(isMd)
      .map((f) => f.entry)
      .sort((a, b) => b.name.localeCompare(a.name)),
  };
}

/** A topic's PDF for a ledger key, by the `Sources/<key>.pdf` convention. */
export function fileForKey(files: readonly FileEntry[], key: string): FileEntry | null {
  const want = key.toLowerCase();
  return files.find((f) => stem(f.name).toLowerCase() === want) ?? null;
}

export class TopicExistsError extends Error {}

/** Makes `Research/<name>/` with its brief, an empty sources table and the
 *  Sources folder; returns the folder name. A taken name is refused, never
 *  stepped aside, so two topics can't share a title. */
export async function createTopic(input: { title: string; question: string; kind: Brief["kind"]; context: string }): Promise<string> {
  const name = topicFolderName(input.title);
  if (!name) throw new Error("Give the topic a name with letters or numbers in it");
  await ensureFolder(RESEARCH_DIR);
  try {
    await createFolder(topicRel(name));
  } catch (e) {
    if (parseDriveError(e).kind === "exists") throw new TopicExistsError(`There's already a topic called “${name}”`);
    throw e;
  }
  await createFolder(topicPath(name, SOURCES_DIR));
  const brief = await createDocument(TOP_LEVEL, "brief", topicRel(name));
  await saveDocument(brief, briefText(name, { question: input.question, kind: input.kind, created: today() }, input.context));
  const sources = await createDocument(TOP_LEVEL, "sources", topicRel(name));
  await saveDocument(sources, EMPTY_LEDGER);
  announceDriveChange(TOP_LEVEL.id);
  return name;
}

/** A folder of the student's own, made if it isn't there. */
async function ensureFolder(rel: string): Promise<void> {
  try {
    await createFolder(rel);
  } catch (e) {
    if (parseDriveError(e).kind !== "exists") throw e;
  }
}

/** Saves a topic file through its document row when it has one, so the
 *  editor knows the text is the app's own. */
async function writeTopicFile(rel: string, text: string): Promise<void> {
  const file = await getFileByRelativePath(rel);
  if (file) await saveDocument(file, text);
  else await invoke<number>("write_document", { relativePath: rel, content: text });
}

/** Writes one row's Status into `sources.md`, read fresh so an edit the agent
 *  made since the page loaded is kept. Throws when that edit moved the row. */
export async function setSourceStatus(name: string, row: SourceRow, status: SourceStatus): Promise<void> {
  const rel = topicPath(name, TOPIC_FILES.sources);
  const next = withStatus(await readCourseFile(rel), row, status);
  if (next == null) throw new Error("The sources table changed while you were looking. It has been reloaded: try again.");
  await writeTopicFile(rel, next);
}

/** Ticks or unticks one action in `supervision.md`, read fresh the same way. */
export async function setActionDone(name: string, action: Action, done: boolean): Promise<void> {
  const rel = topicPath(name, TOPIC_FILES.supervision);
  const next = withActionDone(await readCourseFile(rel), action, done);
  if (next == null) throw new Error("supervision.md changed while you were looking. It has been reloaded: try again.");
  await writeTopicFile(rel, next);
}

/** A new draft, `Drafts/<title>.md`, holding its title as a heading; returns
 *  its path. A title already taken is stepped aside by `create_document`. */
export async function createDraft(name: string, title: string): Promise<string> {
  const clean = title.replace(/\s+/g, " ").trim();
  if (!clean) throw new Error("Give the draft a title");
  const dir = topicPath(name, DRAFTS_DIR);
  await ensureFolder(dir);
  const file = await createDocument(TOP_LEVEL, clean, dir);
  await saveDocument(file, `# ${clean}\n\n`);
  announceDriveChange(TOP_LEVEL.id);
  return file.relative_path;
}

/** The folder a picked or dropped file goes to: PDFs are sources, anything
 *  else is the student's own project material. */
export const dropFolder = (path: string) => (fileKindOf(path).id === "pdf" ? SOURCES_DIR : PROJECT_DIR);

/** Copies files into one of the topic's folders, made first if needed. */
export async function addToTopic(name: string, dir: typeof SOURCES_DIR | typeof PROJECT_DIR, paths: string[]) {
  const rel = topicPath(name, dir);
  await ensureFolder(rel);
  return addUploads(TOP_LEVEL, paths, rel);
}
