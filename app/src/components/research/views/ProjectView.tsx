import { useRef } from "react";
import { CalendarCheck, FolderSimple, Plus } from "@phosphor-icons/react";

import { SectionHeading } from "@/components/research/SectionHeading";
import { Button } from "@/components/ui/button";
import { useScrollFade } from "@/hooks/ui/useScrollFade";
import type { FileEntry } from "@/lib/drive/listing";
import { fmtAgo, fmtBytes } from "@/lib/format/format";
import { fileKindOf } from "@/lib/files/kinds";
import { openLibraryPath } from "@/lib/files/openFile";
import { PROJECT_DIR, topicPath } from "@/lib/research/paths";
import { meetingPrompt } from "@/lib/research/prompts";
import type { Decision } from "@/lib/research/supervision";
import type { Topic } from "@/lib/research/topics";
import { cn } from "@/lib/utils";

/**
 * The student's own project, as the supervisor sees it: the files brought
 * over from where the work runs (specs, progress notes, result summaries,
 * report drafts, a repository digest), the decisions logged at check-ins, and
 * the meeting briefs the supervisor wrote.
 */
export function ProjectView({
  topic,
  folder,
  adding,
  onAdd,
  onChat,
}: {
  topic: Topic;
  folder: string;
  adding: boolean;
  onAdd: () => void;
  onChat: (prompt: string) => void;
}) {
  const decisions = topic.supervision?.decisions ?? [];
  const projectRoot = topicPath(topic.name, PROJECT_DIR);

  return (
    <>
      <section aria-labelledby="project-heading" className="space-y-3">
        <SectionHeading
          id="project-heading"
          title="Your project"
          meta={topic.projectFiles.length ? String(topic.projectFiles.length) : null}
          hint="Your own project's files. The supervisor reads them at every check-in, and they're never cited as sources. Bring summaries across, never datasets, indexes or keys."
          actions={
            <Button size="sm" onClick={onAdd} disabled={adding}>
              <Plus />
              {adding ? "Adding…" : "Add files"}
            </Button>
          }
        />
        {topic.projectFiles.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center">
            <FolderSimple size={28} weight="light" className="text-muted-foreground" aria-hidden />
            <div className="space-y-1">
              <p className="text-sm text-foreground">No project files yet</p>
              <p className="max-w-md text-[12.5px] text-muted-foreground">
                Add your spec, progress notes, run summaries and report drafts: the small text files that say what you're doing and what
                you've found. Drop them on this page: files that aren't PDFs land here.
              </p>
            </div>
          </div>
        ) : (
          <ul aria-label="Project files" className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border">
            {topic.projectFiles.map((f) => (
              <ProjectFile key={f.relativePath} file={f} label={f.relativePath.slice(projectRoot.length + 1)} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="decisions-heading" className="space-y-3">
        <SectionHeading
          id="decisions-heading"
          title="Decisions"
          meta={decisions.length ? String(decisions.length) : null}
          hint="What was decided, why and on what evidence, as logged at check-ins. Your methods chapter's justifications start here."
        />
        {decisions.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">No decisions logged yet.</p>
        ) : (
          <DecisionsTable decisions={decisions} />
        )}
      </section>

      <section aria-labelledby="meetings-heading" className="space-y-3">
        <SectionHeading
          id="meetings-heading"
          title="Meeting briefs"
          hint="One page for each meeting with your supervisor: progress, results traced to your files, the decisions you need and your questions."
          actions={
            <Button size="sm" variant="outline" onClick={() => onChat(meetingPrompt(folder))}>
              <CalendarCheck />
              Prepare a meeting brief
            </Button>
          }
        />
        {topic.meetings.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">No meeting briefs yet.</p>
        ) : (
          <ul aria-label="Meeting briefs" className="flex flex-wrap gap-1.5">
            {topic.meetings.map((m) => (
              <li key={m.relativePath}>
                <button
                  type="button"
                  onClick={() => openLibraryPath(m.relativePath)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[12.5px] tabular-nums text-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/25"
                >
                  <CalendarCheck size={14} className="shrink-0 text-muted-foreground" aria-hidden />
                  {m.name.replace(/\.md$/i, "")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function ProjectFile({ file, label }: { file: FileEntry; label: string }) {
  const kind = fileKindOf(file.name);
  const FileIcon = kind.icon;
  return (
    <li>
      <button
        type="button"
        onClick={() => openLibraryPath(file.relativePath)}
        className={cn(
          "flex min-h-11 w-full items-center gap-3 px-3.5 py-2 text-left outline-none transition-colors",
          "hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/25",
        )}
      >
        <FileIcon size={16} className={cn("shrink-0", kind.tone)} aria-hidden />
        <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">{label}</span>
        <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
          {fmtBytes(file.size)}
          {file.modified ? ` · ${fmtAgo(file.modified)}` : ""}
        </span>
      </button>
    </li>
  );
}

/** Wide enough to read on a narrow pane; it scrolls inside the card, the cut
 *  edge faded, while the card's border stays put. */
function DecisionsTable({ decisions }: { decisions: readonly Decision[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollFade(ref, "x");
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div ref={ref} className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-[12.5px]">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th scope="col" className="w-[96px] px-3 py-2 font-medium">Date</th>
              <th scope="col" className="px-3 py-2 font-medium">Decision</th>
              <th scope="col" className="px-3 py-2 font-medium">Why</th>
              <th scope="col" className="px-3 py-2 font-medium">Evidence</th>
            </tr>
          </thead>
          <tbody data-selectable className="divide-y divide-border/60 align-top">
            {decisions.map((d, i) => (
              <tr key={`${i}:${d.decision}`}>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{d.date}</td>
                <td className="px-3 py-2 text-foreground">{d.decision}</td>
                <td className="px-3 py-2 text-muted-foreground">{d.why}</td>
                <td className="px-3 py-2 text-muted-foreground">{d.evidence}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
