import { BookBookmark, PenNib, Plus } from "@phosphor-icons/react";

import { DraftCard } from "@/components/research/DraftCard";
import { SectionHeading } from "@/components/research/SectionHeading";
import { Button } from "@/components/ui/button";
import { openLibraryPath } from "@/lib/files/openFile";
import { uncitedSources } from "@/lib/research/citations";
import { TOPIC_FILES, topicPath, topicRel } from "@/lib/research/paths";
import { bibPrompt } from "@/lib/research/prompts";
import type { Topic } from "@/lib/research/topics";

/** How many uncited sources are named before "and N more". */
const UNCITED_SHOWN = 8;

/**
 * The topic's writing: the literature review and the student's drafts, each
 * with its citation check, and `references.bib` beside them so a draft
 * converts with pandoc. Sources the student included but no draft cites yet
 * are listed under, as a review's blind spots.
 */
export function WritingView({
  topic,
  folder,
  onChat,
  onNewDraft,
}: {
  topic: Topic;
  folder: string;
  onChat: (prompt: string) => void;
  onNewDraft: () => void;
}) {
  const drafts = topic.drafts;
  const bib = topic.bibKeys;
  const verified = topic.ledger.rows.filter((r) => r.verified);
  const missingFromBib = bib ? verified.filter((r) => !bib.has(r.key)).length : 0;
  const uncited = uncitedSources(topic.ledger.rows, drafts.map((d) => d.check));
  const inner = (path: string) => path.slice(topicRel(topic.name).length + 1);

  return (
    <section aria-labelledby="writing-heading" className="space-y-4">
      <SectionHeading
        id="writing-heading"
        title="Writing"
        meta={drafts.length ? String(drafts.length) : null}
        hint={
          <>
            Cite as <span className="font-medium text-foreground">[@key, p. 4]</span>, pandoc's syntax, so a draft converts to Word or LaTeX with
            references.bib. Each draft is checked against the sources table, your reading notes and references.bib.
          </>
        }
        actions={
          <>
            <Button size="sm" onClick={onNewDraft}>
              <Plus />
              New draft
            </Button>
            <Button size="sm" variant="outline" onClick={() => onChat(bibPrompt(folder))} disabled={verified.length === 0}>
              {bib ? "Update references.bib" : "Build references.bib"}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground">
        <BookBookmark size={14} className="shrink-0" aria-hidden />
        {bib ? (
          <>
            <button
              type="button"
              onClick={() => openLibraryPath(topicPath(topic.name, TOPIC_FILES.bib))}
              className="rounded-sm font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/25"
            >
              references.bib
            </button>
            <span className="tabular-nums">{bib.size === 1 ? "1 entry" : `${bib.size} entries`}</span>
            {missingFromBib > 0 && (
              <span className="text-warning">
                · {missingFromBib === 1 ? "1 verified source has no entry" : `${missingFromBib} verified sources have no entry`}
              </span>
            )}
          </>
        ) : (
          <span>
            No references.bib yet. The agent adds an entry for each source it verifies
            {verified.length ? ", or builds it now from the verified sources." : "."}
          </span>
        )}
      </div>

      {drafts.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <PenNib size={28} weight="light" className="text-muted-foreground" aria-hidden />
          <div className="space-y-1">
            <p className="text-sm text-foreground">No drafts yet</p>
            <p className="max-w-md text-[12.5px] text-muted-foreground">
              Write a report, a chapter or a section here. Your supervisor can review it, and every citation is checked as you write. The
              literature review appears here once the Write stage drafts it.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={onNewDraft}>New draft</Button>
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Drafts">
          {drafts.map((d) => (
            <DraftCard key={d.path} draft={d} at={inner(d.path)} onChat={onChat} />
          ))}
        </ul>
      )}

      {uncited.length > 0 && drafts.length > 0 && (
        <p data-selectable className="text-[12.5px] text-muted-foreground">
          {uncited.length === 1 ? "1 included source isn't cited in any draft: " : `${uncited.length} included sources aren't cited in any draft: `}
          {uncited.slice(0, UNCITED_SHOWN).map((r) => r.key).join(", ")}
          {uncited.length > UNCITED_SHOWN && `, and ${uncited.length - UNCITED_SHOWN} more`}.
        </p>
      )}
    </section>
  );
}
