import { useState } from "react";
import { ArrowClockwise, ChatCircleText, FilePdf, LinkSimple, Plus } from "@phosphor-icons/react";

import { AddByLink } from "@/components/research/AddByLink";
import { OutputsList } from "@/components/research/OutputsList";
import { SectionHeading } from "@/components/research/SectionHeading";
import { SourcesTable } from "@/components/research/SourcesTable";
import { StageTracker } from "@/components/research/StageTracker";
import { Button } from "@/components/ui/button";
import { openLibraryPath } from "@/lib/files/openFile";
import type { SourceRow, SourceStatus } from "@/lib/research/ledger";
import { NOTES_DIR, topicPath } from "@/lib/research/paths";
import { addPapersPrompt, radarPrompt } from "@/lib/research/prompts";
import { cataloguePrompt, nextStage, stagePrompt, type StageId, type StageInfo } from "@/lib/research/stages";
import type { Topic } from "@/lib/research/topics";

/**
 * The literature: the six stages (each starts a chat), the sources table with
 * the student's screening, PDFs no row names yet, and the topic's output
 * files. Papers come in as PDFs, by link through the agent, or from a check
 * for new work on the searches already logged.
 */
export function LiteratureView({
  topic,
  folder,
  stages,
  pending,
  adding,
  onChat,
  onAddPdfs,
  onStatus,
}: {
  topic: Topic;
  folder: string;
  stages: readonly StageInfo[];
  pending: string | null;
  adding: boolean;
  onChat: (prompt: string) => void;
  onAddPdfs: () => void;
  onStatus: (row: SourceRow, status: SourceStatus) => void;
}) {
  const [linking, setLinking] = useState(false);
  const next = nextStage(stages);
  const start = (stage: StageId) => onChat(stagePrompt(stage, folder, topic.brief.kind));
  const listed = new Set(topic.ledger.rows.map((r) => r.key.toLowerCase()));
  const unlisted = topic.sourceFiles.filter((f) => !listed.has(f.name.replace(/\.[^.]+$/, "").toLowerCase()));
  const counts = topic.facts.counts;

  return (
    <>
      <section aria-labelledby="stages-heading" className="space-y-3">
        <SectionHeading
          id="stages-heading"
          title="Workflow"
          hint="Each stage opens a chat with the research agent beside this page. Read the message, change it if you like, then send."
          actions={
            <Button size="sm" onClick={() => start(next?.id ?? "write")}>
              <ChatCircleText weight="fill" />
              {next ? `${next.state === "started" ? "Continue" : "Start"}: ${next.label}` : "Revise the review"}
            </Button>
          }
        />
        <StageTracker stages={stages} next={next?.id ?? null} onStart={start} />
      </section>

      <section aria-labelledby="sources-heading" className="space-y-3">
        <SectionHeading
          id="sources-heading"
          title="Sources"
          meta={counts.total ? `${counts.verified}/${counts.total} verified` : null}
          hint="Screening is your call: set each paper's status here. The agent suggests, with its reason in the note."
          actions={
            <>
              <Button size="sm" variant="outline" onClick={onAddPdfs} disabled={adding}>
                <Plus />
                {adding ? "Adding…" : "Add PDFs"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setLinking(true)} disabled={linking} aria-expanded={linking}>
                <LinkSimple />
                Add by link
              </Button>
              {(counts.total > 0 || topic.facts.hasLog) && (
                <Button size="sm" variant="ghost" onClick={() => onChat(radarPrompt(folder))}>
                  <ArrowClockwise />
                  Check for new papers
                </Button>
              )}
            </>
          }
        />
        {linking && (
          <AddByLink
            onCancel={() => setLinking(false)}
            onAdd={(links) => {
              setLinking(false);
              onChat(addPapersPrompt(folder, links));
            }}
          />
        )}
        {topic.ledger.malformed ? (
          <p role="alert" className="rounded-xl border border-destructive/30 px-4 py-3 text-[13px] text-destructive">
            sources.md has a table without Key and Title columns. Ask the agent to rewrite it in the research skill's format.
          </p>
        ) : topic.ledger.rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center">
            <FilePdf size={28} weight="light" className="text-muted-foreground" aria-hidden />
            <div className="space-y-1">
              <p className="text-sm text-foreground">No sources yet</p>
              <p className="max-w-md text-[12.5px] text-muted-foreground">
                Ask the agent to search DBLP, OpenAlex, Semantic Scholar and arXiv, add papers you know by link, or drop PDFs you already have onto this page.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => start("search")}>Search for papers</Button>
          </div>
        ) : (
          <SourcesTable
            rows={topic.ledger.rows}
            counts={counts}
            files={topic.sourceFiles}
            noteKeys={topic.noteKeys}
            notePath={(key) => topicPath(topic.name, `${NOTES_DIR}/${key}.md`)}
            pending={pending}
            onStatus={onStatus}
          />
        )}
        {unlisted.length > 0 && (
          <div className="space-y-2 rounded-xl border border-border px-4 py-3">
            <p className="text-[13px] text-foreground">
              {unlisted.length === 1 ? "1 document isn't in the table yet" : `${unlisted.length} documents aren't in the table yet`}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {unlisted.map((f) => (
                <li key={f.relativePath}>
                  <button
                    type="button"
                    onClick={() => openLibraryPath(f.relativePath)}
                    className="inline-flex h-8 max-w-[260px] items-center gap-1.5 rounded-full border border-border px-3 text-[12.5px] text-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/25"
                  >
                    <FilePdf size={14} className="shrink-0 text-filetype-red" aria-hidden />
                    <span className="truncate">{f.name}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Button size="sm" variant="ghost" className="-ml-2" onClick={() => onChat(cataloguePrompt(folder))}>
              Ask the agent to catalogue them
            </Button>
          </div>
        )}
      </section>

      <section aria-labelledby="outputs-heading" className="space-y-3">
        <SectionHeading id="outputs-heading" title="Outputs" hint="Markdown files in the topic's folder. Open one to read or edit it." />
        <OutputsList name={topic.name} outputs={topic.outputs} notes={topic.facts.notes} />
      </section>
    </>
  );
}
