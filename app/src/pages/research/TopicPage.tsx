import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChatCircleText, FolderOpen } from "@phosphor-icons/react";

import { NewDraftDialog } from "@/components/research/NewDraftDialog";
import { ResearchHeader } from "@/components/research/ResearchHeader";
import { LiteratureView } from "@/components/research/views/LiteratureView";
import { OverviewView } from "@/components/research/views/OverviewView";
import { ProjectView } from "@/components/research/views/ProjectView";
import { asTopicView, type TopicView } from "@/components/research/views/topicView";
import { WritingView } from "@/components/research/views/WritingView";
import { Button } from "@/components/ui/button";
import { DropOverlay } from "@/components/ui/layout/DropOverlay";
import { SkeletonRows } from "@/components/ui/layout/PageParts";
import { ViewTabs, type ViewTab } from "@/components/ui/table/ViewTabs";
import { useFileDrop } from "@/hooks/gestures/useFileDrop";
import { useResearchChat } from "@/hooks/research/useResearchChat";
import { useScrollFade } from "@/hooks/ui/useScrollFade";
import { parseDriveError } from "@/lib/drive/commands";
import { DRIVE_CHANGED_EVENT } from "@/lib/drive/listing";
import { scheduleOwnReconcile } from "@/lib/drive/reconcile";
import { driveFolderHref } from "@/lib/drive/routes";
import { TOP_LEVEL } from "@/lib/files/libraryLayout";
import { pickUploads, UPLOADS_CHANGED_EVENT } from "@/lib/files/uploads";
import { DOCUMENTS_CHANGED_EVENT } from "@/lib/notes/documents";
import { kindLabel } from "@/lib/research/brief";
import type { SourceRow, SourceStatus } from "@/lib/research/ledger";
import { PROJECT_DIR, RESEARCH_HREF, SOURCES_DIR, topicRel } from "@/lib/research/paths";
import { askPrompt, topicStages } from "@/lib/research/stages";
import type { Action } from "@/lib/research/supervision";
import { addToTopic, dropFolder, loadTopic, setActionDone, setSourceStatus, type Topic } from "@/lib/research/topics";
import { revealSideways } from "@/lib/ui/scrollWithin";
import { anyRunning, useHarnessStore } from "@/stores/chat/harnessStore";

/** While an agent works, the page reads the folder this often, so what it
 *  writes (rows, notes, supervision.md) appears as it writes it. */
const LIVE_MS = 4000;

type Load = { state: "loading" } | { state: "missing" } | { state: "error"; message: string } | { state: "ready"; topic: Topic };
type Destination = typeof SOURCES_DIR | typeof PROJECT_DIR;

const VIEW_LABEL: Record<TopicView, string> = {
  overview: "Overview",
  literature: "Literature",
  writing: "Writing",
  project: "Project",
};

/**
 * /research/:topic — one topic's workspace in four views: the supervisor's
 * Overview (focus, actions, milestones, risks), the Literature (stages,
 * sources, screening), Writing (drafts and their citation checks) and the
 * student's Project files. Everything is read from the folder; every ask
 * starts a chat with the research agent beside the page. Dropping files adds
 * PDFs to `Sources/` and anything else to `Project/`.
 */
export default function TopicPage() {
  const name = decodeURIComponent(useParams().topic ?? "");
  const navigate = useNavigate();
  const startChat = useResearchChat();
  const [params, setParams] = useSearchParams();
  const view = asTopicView(params.get("view"));
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [pending, setPending] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [adding, setAdding] = useState<Destination | null>(null);
  const [drafting, setDrafting] = useState(false);
  const agentBusy = useHarnessStore((s) => anyRunning(s.live));

  const reload = useCallback(async () => {
    try {
      const topic = await loadTopic(name);
      setLoad({ state: "ready", topic });
    } catch (e) {
      setLoad(parseDriveError(e).kind === "not_found" ? { state: "missing" } : { state: "error", message: parseDriveError(e).message });
    }
  }, [name]);

  useEffect(() => {
    setLoad({ state: "loading" });
    void reload();
    // Rows for files an agent downloaded, so they are parsed and searchable.
    scheduleOwnReconcile({ id: TOP_LEVEL.id, code: TOP_LEVEL.code });
    const again = () => void reload();
    const events = [DRIVE_CHANGED_EVENT, UPLOADS_CHANGED_EVENT, DOCUMENTS_CHANGED_EVENT];
    for (const e of events) window.addEventListener(e, again);
    return () => {
      for (const e of events) window.removeEventListener(e, again);
    };
  }, [reload]);

  // Live while an agent turn runs, and once more when it ends.
  useEffect(() => {
    if (!agentBusy) {
      void reload();
      return;
    }
    const timer = setInterval(() => void reload(), LIVE_MS);
    return () => clearInterval(timer);
  }, [agentBusy, reload]);

  /** Copies files in: all to `into`, or, for a drop, each by its kind. */
  const addFiles = useCallback(async (paths: string[], into?: Destination) => {
    if (!paths.length) return;
    const groups = new Map<Destination, string[]>();
    for (const p of paths) {
      const dir = into ?? dropFolder(p);
      groups.set(dir, [...(groups.get(dir) ?? []), p]);
    }
    setAdding(into ?? (groups.size === 1 ? [...groups.keys()][0] : SOURCES_DIR));
    setProblem(null);
    try {
      const failed: string[] = [];
      for (const [dir, files] of groups) {
        const outcomes = await addToTopic(name, dir, files);
        failed.push(...outcomes.filter((o) => o.error).map((o) => `${o.source}: ${o.error}`));
      }
      if (failed.length) setProblem(failed.join("\n"));
    } catch (e) {
      setProblem(parseDriveError(e).message || "Couldn't add those files");
    } finally {
      setAdding(null);
      void reload();
    }
  }, [name, reload]);

  const dropRef = useRef<HTMLDivElement>(null);
  const dropping = useFileDrop(dropRef, (paths) => void addFiles(paths));
  const tabsRef = useRef<HTMLDivElement>(null);
  useScrollFade(tabsRef, "x", load.state);
  // On a narrow pane the open tab could rest under the fade, or off the edge.
  useEffect(() => {
    const strip = tabsRef.current;
    const tab = strip?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (strip && tab) revealSideways(strip, tab, 24);
  }, [view, load.state]);

  const changeStatus = useCallback(async (row: SourceRow, status: SourceStatus) => {
    if (row.status === status) return;
    setPending(row.key);
    setProblem(null);
    try {
      await setSourceStatus(name, row, status);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(null);
      void reload();
    }
  }, [name, reload]);

  const toggleAction = useCallback(async (action: Action, done: boolean) => {
    setPendingAction(action.line);
    setProblem(null);
    try {
      await setActionDone(name, action, done);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setPendingAction(null);
      void reload();
    }
  }, [name, reload]);

  const setView = (next: TopicView) => setParams(next === "overview" ? {} : { view: next }, { replace: true });
  const folder = topicRel(name);
  const topic = load.state === "ready" ? load.topic : null;
  const stages = useMemo(() => (topic ? topicStages(topic.facts) : []), [topic]);
  const pick = (into: Destination) => async () => addFiles(await pickUploads(), into);

  return (
    <>
      <ResearchHeader title={name} inTopic meta={topic ? kindLabel(topic.brief.kind) : null} />
      <div ref={dropRef} className="page-scroll relative min-h-0 flex-1 @container/topic">
        <DropOverlay show={dropping && topic != null} label="Drop to add: PDFs go to Sources, other files to Project" />
        <div className="mx-auto max-w-5xl px-6 py-6">
          {load.state === "loading" ? (
            <div className="space-y-6" aria-busy="true" aria-label="Loading topic">
              <SkeletonRows count={2} rowClassName="h-6" className="max-w-xl" />
              <SkeletonRows count={1} rowClassName="h-9 rounded-full" className="max-w-md" />
              <SkeletonRows count={1} rowClassName="h-[148px] rounded-xl" />
              <SkeletonRows count={3} rowClassName="h-14 rounded-xl" />
            </div>
          ) : load.state === "missing" ? (
            <div className="space-y-3 rounded-xl border border-dashed border-border px-6 py-10 text-center">
              <p className="text-sm text-foreground">This topic's folder is gone</p>
              <p className="text-[12.5px] text-muted-foreground">{folder} was moved, renamed or deleted.</p>
              <Button size="sm" variant="outline" asChild>
                <Link to={RESEARCH_HREF}>All topics</Link>
              </Button>
            </div>
          ) : load.state === "error" ? (
            <div role="alert" className="space-y-2 rounded-xl border border-destructive/30 px-4 py-3">
              <p className="text-[13px] text-destructive">Couldn't read this topic: {load.message}</p>
              <Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>
            </div>
          ) : (
            <>
              <section aria-labelledby="topic-title" className="space-y-3">
                <h2 id="topic-title" className="text-[22px] font-semibold leading-tight tracking-tight text-foreground">{load.topic.name}</h2>
                {load.topic.brief.question ? (
                  <p data-selectable className="max-w-3xl text-[15px] leading-relaxed text-foreground/85">{load.topic.brief.question}</p>
                ) : (
                  <p className="text-[13px] text-muted-foreground">No question in brief.md yet.</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => startChat(askPrompt(folder))}>
                    <ChatCircleText />
                    Ask the agent
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => navigate(driveFolderHref(folder))}>
                    <FolderOpen />
                    Show in Drive
                  </Button>
                </div>
                {problem && (
                  <p role="alert" className="whitespace-pre-line text-[12.5px] text-destructive">{problem}</p>
                )}
              </section>

              {/* A narrow pane scrolls the tabs sideways. The 4px of padding, cancelled
                  by the margins, keeps the focus outline inside the clip. */}
              <div
                ref={tabsRef}
                className="-mx-1 -mb-1 mt-5 overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <ViewTabs
                  className="w-max min-w-full border-b border-border"
                  tabs={tabsFor(load.topic)}
                  value={view}
                  onChange={setView}
                />
              </div>

              <div role="tabpanel" aria-label={VIEW_LABEL[view]} className="space-y-10 pt-6">
                {view === "overview" ? (
                  <OverviewView
                    topic={load.topic}
                    folder={folder}
                    stages={stages}
                    adding={adding === PROJECT_DIR}
                    pendingAction={pendingAction}
                    onChat={startChat}
                    onAddProject={pick(PROJECT_DIR)}
                    onToggleAction={toggleAction}
                    onView={setView}
                  />
                ) : view === "literature" ? (
                  <LiteratureView
                    topic={load.topic}
                    folder={folder}
                    stages={stages}
                    pending={pending}
                    adding={adding === SOURCES_DIR}
                    onChat={startChat}
                    onAddPdfs={pick(SOURCES_DIR)}
                    onStatus={changeStatus}
                  />
                ) : view === "writing" ? (
                  <WritingView topic={load.topic} folder={folder} onChat={startChat} onNewDraft={() => setDrafting(true)} />
                ) : (
                  <ProjectView
                    topic={load.topic}
                    folder={folder}
                    adding={adding === PROJECT_DIR}
                    onAdd={pick(PROJECT_DIR)}
                    onChat={startChat}
                  />
                )}
              </div>
              <NewDraftDialog topic={name} open={drafting} onOpenChange={setDrafting} onCreated={() => void reload()} />
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** A count beside a tab when there is something waiting there; the words for
 *  it are read out with the tab's name. */
function Badge({ n, words }: { n: number; words: string }) {
  if (!n) return null;
  return (
    <span className="rounded-full bg-secondary px-1.5 text-[11px] font-normal tabular-nums text-muted-foreground">
      {n}
      <span className="sr-only"> {words}</span>
    </span>
  );
}

function tabsFor(topic: Topic): ViewTab<TopicView>[] {
  const openActions = topic.supervision?.actions.filter((a) => !a.done).length ?? 0;
  const issues = topic.drafts.reduce((n, d) => n + d.check.issues.length, 0);
  return [
    { value: "overview", label: VIEW_LABEL.overview, badge: <Badge n={openActions} words="open actions" /> },
    { value: "literature", label: VIEW_LABEL.literature, badge: <Badge n={topic.facts.counts.candidate} words="to screen" /> },
    { value: "writing", label: VIEW_LABEL.writing, badge: <Badge n={issues} words="citation problems" /> },
    { value: "project", label: VIEW_LABEL.project, badge: <Badge n={topic.projectFiles.length} words="files" /> },
  ];
}
