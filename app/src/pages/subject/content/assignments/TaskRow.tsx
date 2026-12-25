import { PencilLine, Rocket } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { filePageHref, openFileSmart } from "@/lib/files/openFile";
import { FileRecency, fileRecency } from "@/components/files/FileRecency";
import { fmtDue } from "@/lib/format/format";
import type { Group, TaskDoc } from "./grouping";

export function TaskRow({ task: t, group }: { task: TaskDoc; group: Group }) {
  const muted = group === "closed" || group === "done";
  const Icon = t.kind === "quiz" ? Rocket : PencilLine;
  return (
    <button
      data-tab-href={filePageHref(t.file) ?? undefined}
      onClick={() => openFileSmart(t.file)}
      className={cn(
        "w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-surface transition-colors",
        muted && "opacity-70",
      )}
    >
      <Icon size={13} className="shrink-0 opacity-60" />
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] text-foreground truncate">
          {t.title}
        </span>
        <span className="block text-[11px] text-muted-foreground truncate">
          <span className={cn(group === "overdue" && "text-warning")}>
            {t.due ? `Due ${fmtDue(t.due)}` : "No due date"}
          </span>
          {t.points != null && ` · ${t.points} pts`}
        </span>
      </span>
      {/* Handed-in work is finished, so it never asks to be read as new. */}
      {group === "done" && fileRecency(t.file) ? null : <FileRecency file={t.file} />}
    </button>
  );
}
