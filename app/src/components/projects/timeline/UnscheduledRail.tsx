import { cn } from "@/lib/utils";
import type { DbProject, DbProjectTask } from "@/lib/planning/projects";
import { TaskGlyph } from "../tasks/TaskMarks";
import { taskVariant } from "../tasks/columnVariant";

/** Undated tasks are listed rather than hidden, like the calendar's "Due"
 *  strip. */
export function UnscheduledRail({
  project,
  tasks,
}: {
  project: DbProject;
  tasks: DbProjectTask[];
}) {
  return (
    // The room on the right is the floating ask button's (`DockPill`), so it
    // never covers a task.
    <div className="min-h-[4.5rem] shrink-0 border-t border-border-subtle py-2 pl-5 pr-60 @max-[46rem]/dockpane:pr-[4.5rem]">
      <div className="flex items-baseline gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">Unscheduled</span>
        <span className="text-[11px] tabular-nums text-muted-foreground/60">{tasks.length}</span>
      </div>
      <div className="mt-1.5 flex max-h-[68px] flex-wrap gap-1.5 overflow-y-auto">
        {tasks.map((t) => (
          <span
            key={t.id}
            title={t.title}
            className="inline-flex max-w-52 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[11px]"
          >
            <TaskGlyph variant={taskVariant(project, t.column_id)} size={10} />
            <span
              className={cn(
                "truncate",
                t.done_at ? "text-muted-foreground line-through" : "text-foreground",
              )}
            >
              {t.title}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
