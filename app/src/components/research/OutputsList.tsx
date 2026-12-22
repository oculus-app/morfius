import { ChartBar, ChartLineUp, ClipboardText, FileText, ListMagnifyingGlass, NotePencil, Table, Target } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";

import { openLibraryPath } from "@/lib/files/openFile";
import { driveFolderHref } from "@/lib/drive/routes";
import { NOTES_DIR, TOPIC_FILES, topicPath } from "@/lib/research/paths";
import type { Topic } from "@/lib/research/topics";
import { navigateActive } from "@/lib/shell/tabRouters";
import { cn } from "@/lib/utils";

const OUTPUTS: { key: keyof typeof TOPIC_FILES; label: string; blurb: string; icon: Icon }[] = [
  { key: "brief", label: "Brief", blurb: "Question, perspectives, criteria", icon: Target },
  { key: "review", label: "Review", blurb: "The literature review draft", icon: FileText },
  { key: "matrix", label: "Synthesis matrix", blurb: "Papers against themes", icon: Table },
  { key: "gaps", label: "Gaps", blurb: "Contradictions and open questions", icon: ChartBar },
  { key: "results", label: "Reported results", blurb: "Numbers papers report, with pages", icon: ChartLineUp },
  { key: "log", label: "Search log", blurb: "Every query, for reproducibility", icon: ListMagnifyingGlass },
  { key: "sources", label: "Sources table", blurb: "sources.md as written", icon: ClipboardText },
];

/** The topic's files as cards: one that exists opens beside the page, one
 *  not written yet is shown muted and says so. Notes open their folder. */
export function OutputsList({ name, outputs, notes }: { name: string; outputs: Topic["outputs"]; notes: number }) {
  return (
    <ul className="grid gap-2 @lg/topic:grid-cols-2 @4xl/topic:grid-cols-3" aria-label="Outputs">
      {OUTPUTS.map((o) => (
        <li key={o.key} className="flex">
          <OutputCard
            icon={o.icon}
            label={o.label}
            blurb={outputs[o.key] ? o.blurb : "Not written yet"}
            available={outputs[o.key]}
            onOpen={() => openLibraryPath(topicPath(name, TOPIC_FILES[o.key]))}
          />
        </li>
      ))}
      <li className="flex">
        <OutputCard
          icon={NotePencil}
          label="Reading notes"
          blurb={notes ? `${notes} ${notes === 1 ? "note" : "notes"}` : "Not written yet"}
          available={notes > 0}
          onOpen={() => navigateActive(driveFolderHref(topicPath(name, NOTES_DIR)))}
        />
      </li>
    </ul>
  );
}

function OutputCard({
  icon: CardIcon,
  label,
  blurb,
  available,
  onOpen,
}: {
  icon: Icon;
  label: string;
  blurb: string;
  available: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!available}
      className={cn(
        "flex min-h-14 w-full items-center gap-3 rounded-xl border border-border px-3.5 py-2.5 text-left outline-none transition-colors",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25",
        available ? "bg-card hover:bg-accent/60" : "cursor-default border-dashed",
      )}
    >
      <CardIcon size={18} className={cn("shrink-0", available ? "text-foreground" : "text-muted-foreground")} aria-hidden />
      <span className="min-w-0">
        <span className={cn("block truncate text-[13px] font-medium", available ? "text-foreground" : "text-muted-foreground")}>{label}</span>
        <span className="block truncate text-[12px] text-muted-foreground">{blurb}</span>
      </span>
    </button>
  );
}
