import { useMemo, useState } from "react";
import { ArrowSquareOut, FilePdf, NotePencil, SealCheck, SealQuestion } from "@phosphor-icons/react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FileEntry } from "@/lib/drive/listing";
import { SOURCE_STATUSES, webLink, type LedgerCounts, type SourceRow, type SourceStatus } from "@/lib/research/ledger";
import { fileForKey } from "@/lib/research/topics";
import { openLink } from "@/lib/shell/tabRouters";
import { openLibraryPath } from "@/lib/files/openFile";
import { cn } from "@/lib/utils";

type Filter = "all" | SourceStatus;

const FILTERS: { value: Filter; label: string; count: (c: LedgerCounts) => number }[] = [
  { value: "all", label: "All", count: (c) => c.total },
  { value: "candidate", label: "To screen", count: (c) => c.candidate },
  { value: "included", label: "Included", count: (c) => c.included },
  { value: "excluded", label: "Excluded", count: (c) => c.excluded },
];

const STATUS_LABEL: Record<SourceStatus, string> = {
  candidate: "To screen",
  included: "Included",
  excluded: "Excluded",
};

/**
 * `sources.md` as a list: filter chips with counts, then a row per paper —
 * its title (the link opens in the browser), who and where, how it was
 * found, the agent's note, and marks for a PDF in `Sources/`, a reading note
 * and verification. Status is the student's call, set from each row's menu.
 */
export function SourcesTable({
  rows,
  counts,
  files,
  noteKeys,
  notePath,
  pending,
  onStatus,
}: {
  rows: readonly SourceRow[];
  counts: LedgerCounts;
  files: readonly FileEntry[];
  noteKeys: ReadonlySet<string>;
  notePath: (key: string) => string;
  /** The row whose Status is being written. */
  pending: string | null;
  onStatus: (row: SourceRow, status: SourceStatus) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = useMemo(() => (filter === "all" ? rows : rows.filter((r) => r.status === filter)), [rows, filter]);

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Filter sources" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const on = f.value === filter;
          return (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setFilter(f.value)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] outline-none transition-colors",
                "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25",
                on ? "border-foreground/20 bg-accent font-medium text-foreground" : "border-border text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )}
            >
              {f.label}
              <span className="tabular-nums text-muted-foreground">{f.count(counts)}</span>
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
          {filter === "candidate" ? "Nothing left to screen." : `No ${STATUS_LABEL[filter as SourceStatus]?.toLowerCase() ?? ""} sources.`}
        </p>
      ) : (
        <ul className="divide-y divide-border-subtle rounded-xl border border-border bg-card" aria-label="Sources">
          {shown.map((row) => (
            <SourceItem
              key={`${row.key}:${row.line}`}
              row={row}
              pdf={fileForKey(files, row.key)}
              notePath={noteKeys.has(row.key) ? notePath(row.key) : null}
              pending={pending === row.key}
              onStatus={(s) => onStatus(row, s)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function SourceItem({
  row,
  pdf,
  notePath,
  pending,
  onStatus,
}: {
  row: SourceRow;
  pdf: FileEntry | null;
  notePath: string | null;
  pending: boolean;
  onStatus: (status: SourceStatus) => void;
}) {
  const link = webLink(row.link);
  const byline = [row.authors, row.year, row.venue].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-col gap-2 px-4 py-3 @2xl/topic:flex-row @2xl/topic:items-start @2xl/topic:gap-4">
      <div className="min-w-0 flex-1 space-y-1">
        {link ? (
          <button
            type="button"
            onClick={() => void openLink(link)}
            className="group inline text-left text-[14px] font-medium leading-snug text-foreground outline-none hover:text-brand focus-visible:rounded focus-visible:ring-[3px] focus-visible:ring-ring/25"
          >
            {row.title || row.key}
            <ArrowSquareOut size={12} className="ml-1 inline align-baseline text-muted-foreground" aria-label="Opens the paper's page" />
          </button>
        ) : (
          <p className="text-[14px] font-medium leading-snug text-foreground">{row.title || row.key}</p>
        )}
        {byline && <p className="truncate text-[12.5px] text-muted-foreground">{byline}</p>}
        {row.note && <p className="text-[12.5px] leading-snug text-foreground/80">{row.note}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11.5px] text-muted-foreground">
          <span className="tabular-nums">{row.key}</span>
          {row.foundVia && <span>Found via {row.foundVia}</span>}
          <span className="inline-flex items-center gap-1">
            {row.verified ? (
              <><SealCheck size={13} weight="fill" className="text-brand" aria-hidden />Verified</>
            ) : (
              <><SealQuestion size={13} aria-hidden />Not verified</>
            )}
          </span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {pdf && (
          <MarkButton label={`Open ${pdf.name}`} onClick={() => openLibraryPath(pdf.relativePath)}>
            <FilePdf size={16} className="text-filetype-red" aria-hidden />
          </MarkButton>
        )}
        {notePath && (
          <MarkButton label="Open reading note" onClick={() => openLibraryPath(notePath)}>
            <NotePencil size={16} aria-hidden />
          </MarkButton>
        )}
        <Select value={row.status} onValueChange={(v) => onStatus(v as SourceStatus)} disabled={pending}>
          <SelectTrigger size="sm" aria-label={`Status of ${row.title || row.key}`} className="h-8 w-[118px] text-[12.5px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SOURCE_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </li>
  );
}

function MarkButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/25"
    >
      {children}
    </button>
  );
}
