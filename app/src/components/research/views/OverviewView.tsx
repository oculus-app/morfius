import { Books, ChalkboardTeacher, ChatCircleText, ClockCountdown, FolderSimple, PenNib, Plus } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";

import { SectionHeading } from "@/components/research/SectionHeading";
import { ActionsList } from "@/components/research/supervisor/ActionsList";
import { MilestonesList } from "@/components/research/supervisor/MilestonesList";
import { RisksList } from "@/components/research/supervisor/RisksList";
import { Button } from "@/components/ui/button";
import { today } from "@/lib/research/brief";
import { checkInPrompt, critiquePrompt, meetingPrompt, nextStepPrompt, startSupervisionPrompt } from "@/lib/research/prompts";
import type { StageInfo } from "@/lib/research/stages";
import { nextStage } from "@/lib/research/stages";
import { daysBetween, relativeDays, type Action } from "@/lib/research/supervision";
import type { Topic } from "@/lib/research/topics";
import { cn } from "@/lib/utils";

import type { TopicView } from "./topicView";

/** A check-in older than this is called out. */
const STALE_DAYS = 7;

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The supervisor's side of a topic: the focus it set, when you last checked
 * in, what you agreed to do, the milestones and the risks it sees, all read
 * from `supervision.md`, with the four things to ask it for. Before the first
 * check-in, an invitation to start, pointing at Project for the files it
 * should read. Below, one line each for the other views.
 */
export function OverviewView({
  topic,
  folder,
  stages,
  adding,
  pendingAction,
  onChat,
  onAddProject,
  onToggleAction,
  onView,
}: {
  topic: Topic;
  folder: string;
  stages: readonly StageInfo[];
  adding: boolean;
  pendingAction: number | null;
  onChat: (prompt: string) => void;
  onAddProject: () => void;
  onToggleAction: (action: Action, done: boolean) => void;
  onView: (view: TopicView) => void;
}) {
  const sup = topic.supervision;
  const last = sup?.checkIns[0] ?? null;
  const since = last ? daysBetween(last.date, today()) : null;
  const openActions = sup ? sup.actions.filter((a) => !a.done).length : 0;
  const openRisks = sup ? sup.risks.filter((r) => r.status === "open").length : 0;

  return (
    <>
      <section aria-labelledby="supervisor-heading">
        {sup == null ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border px-5 py-5">
            <div className="flex items-center gap-2.5">
              <ChalkboardTeacher size={22} weight="light" className="text-muted-foreground" aria-hidden />
              <h3 id="supervisor-heading" className="text-[15px] font-semibold text-foreground">Start supervision</h3>
            </div>
            <p className="max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
              Your supervisor reads the brief and your project files and asks where you are. From then on it keeps your focus, milestones,
              actions and risks on this page, updated at every check-in. It also critiques your method and drafts and prepares briefs for
              meetings with your supervisor.
            </p>
            <p className="text-[12.5px] text-muted-foreground">
              {topic.projectFiles.length
                ? `${count(topic.projectFiles.length, "project file")} ready for it to read.`
                : "Add your spec, progress notes and result summaries to Project first, so it starts from your actual work."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => onChat(startSupervisionPrompt(folder))}>
                <ChatCircleText weight="fill" />
                Start supervision
              </Button>
              <Button size="sm" variant="outline" onClick={onAddProject} disabled={adding}>
                <Plus />
                {adding ? "Adding…" : "Add project files"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-border bg-card px-4 py-4">
            <div className="space-y-1">
              <h3 id="supervisor-heading" className="text-[13px] font-medium text-muted-foreground">Focus</h3>
              <p data-selectable className="max-w-3xl whitespace-pre-line text-[15px] leading-relaxed text-foreground">
                {sup.focus || "No focus set. Your supervisor sets one at the next check-in."}
              </p>
            </div>
            <p className="text-[12.5px] text-muted-foreground">
              {last && since != null ? (
                <>
                  Last check-in {relativeDays(-since)}
                  {last.summary && (
                    <>
                      : <span data-selectable>{last.summary}</span>
                    </>
                  )}
                </>
              ) : (
                "No check-ins logged yet."
              )}
            </p>
            {since != null && since >= STALE_DAYS && (
              <p className="flex items-center gap-1.5 text-[12.5px] text-warning">
                <ClockCountdown size={14} weight="bold" aria-hidden />
                It's been {since} days since your last check-in.
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" onClick={() => onChat(checkInPrompt(folder))}>
                <ChatCircleText weight="fill" />
                Check in
              </Button>
              <Button size="sm" variant="outline" onClick={() => onChat(nextStepPrompt(folder))}>
                What should I do next?
              </Button>
              <Button size="sm" variant="outline" onClick={() => onChat(critiquePrompt(folder))}>
                Critique my method
              </Button>
              <Button size="sm" variant="outline" onClick={() => onChat(meetingPrompt(folder))}>
                Prepare a meeting brief
              </Button>
            </div>
          </div>
        )}
      </section>

      {sup && (
        <div className="grid gap-8 @3xl/topic:grid-cols-2">
          <section aria-labelledby="actions-heading" className="space-y-2">
            <SectionHeading id="actions-heading" title="Actions" meta={openActions ? `${openActions} open` : null} />
            <ActionsList actions={sup.actions} pending={pendingAction} onToggle={onToggleAction} />
          </section>
          <div className="space-y-8">
            <section aria-labelledby="milestones-heading" className="space-y-2">
              <SectionHeading id="milestones-heading" title="Milestones" />
              <MilestonesList milestones={sup.milestones} />
            </section>
            <section aria-labelledby="risks-heading" className="space-y-2">
              <SectionHeading id="risks-heading" title="Risks" meta={openRisks ? `${openRisks} open` : null} />
              <RisksList risks={sup.risks} />
            </section>
          </div>
        </div>
      )}

      <section aria-labelledby="glance-heading" className="space-y-3">
        <SectionHeading id="glance-heading" title="Across the topic" />
        <ul className="grid gap-2 @2xl/topic:grid-cols-3">
          <Glance icon={Books} label="Literature" line={literatureLine(stages)} onOpen={() => onView("literature")} />
          <Glance icon={PenNib} label="Writing" line={writingLine(topic)} onOpen={() => onView("writing")} />
          <Glance icon={FolderSimple} label="Project" line={projectLine(topic)} onOpen={() => onView("project")} />
        </ul>
      </section>
    </>
  );
}

function literatureLine(stages: readonly StageInfo[]): string {
  const next = nextStage(stages);
  if (!next) return "Every stage done";
  return next.detail ? `Next: ${next.label} · ${next.detail}` : `Next: ${next.label}`;
}

function writingLine(topic: Topic): string {
  if (topic.drafts.length === 0) return "No drafts yet";
  const issues = topic.drafts.reduce((n, d) => n + d.check.issues.length, 0);
  const drafts = count(topic.drafts.length, "draft");
  return issues ? `${drafts} · ${count(issues, "citation problem")}` : `${drafts} · citations check out`;
}

function projectLine(topic: Topic): string {
  const files = topic.projectFiles.length;
  const decisions = topic.supervision?.decisions.length ?? 0;
  if (!files && !decisions) return "No project files yet";
  return [files && count(files, "file"), decisions && count(decisions, "decision")].filter(Boolean).join(" · ");
}

function Glance({ icon: GlanceIcon, label, line, onOpen }: { icon: Icon; label: string; line: string; onOpen: () => void }) {
  return (
    <li className="flex">
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex min-h-14 w-full items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left outline-none transition-colors",
          "hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25",
        )}
      >
        <GlanceIcon size={18} className="shrink-0 text-foreground" aria-hidden />
        <span className="min-w-0">
          <span className="block text-[13px] font-medium text-foreground">{label}</span>
          <span className="block truncate text-[12px] text-muted-foreground">{line}</span>
        </span>
      </button>
    </li>
  );
}
