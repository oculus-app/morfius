import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Flask } from "@phosphor-icons/react";

import { ResearchHeader } from "@/components/research/ResearchHeader";
import { Button } from "@/components/ui/button";
import { EmptyState, SkeletonRows } from "@/components/ui/layout/PageParts";
import { useResearchOutlet } from "@/layouts/ResearchLayout";
import { kindLabel, today } from "@/lib/research/brief";
import { topicHref } from "@/lib/research/paths";
import { daysBetween, relativeDays } from "@/lib/research/supervision";
import type { TopicSummary } from "@/lib/research/topics";
import { useResearchStore } from "@/stores/research/researchStore";

/** /research: every topic as a card, with New research up top. */
export default function ResearchIndexPage() {
  const { topics, loaded, error } = useResearchStore();
  const { newTopic } = useResearchOutlet();
  // An agent may have changed the folders since the layout read them.
  useEffect(() => {
    void useResearchStore.getState().reload();
  }, []);

  return (
    <>
      <ResearchHeader title="Research" meta={loaded && topics.length ? String(topics.length) : null} />
      <div className="page-scroll min-h-0 flex-1">
        <div className="mx-auto max-w-4xl space-y-5 px-6 py-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h2 className="text-[20px] font-semibold tracking-tight text-foreground">Research</h2>
              <p className="max-w-xl text-[13px] text-muted-foreground">
                A topic gathers its papers, reading notes, drafts and your project's files in one folder. Its agent searches the literature, screens and reads with you, checks every citation in your drafts, and supervises the work: check-ins, actions, risks and feedback.
              </p>
            </div>
            {topics.length > 0 && <Button size="sm" onClick={newTopic}>New research</Button>}
          </div>

          {!loaded ? (
            <SkeletonRows count={3} rowClassName="h-[88px] rounded-xl" className="space-y-3" />
          ) : error ? (
            <div role="alert" className="space-y-2 rounded-xl border border-destructive/30 px-4 py-3">
              <p className="text-[13px] text-destructive">Couldn't read the Research folder: {error}</p>
              <Button size="sm" variant="outline" onClick={() => void useResearchStore.getState().reload()}>
                Try again
              </Button>
            </div>
          ) : topics.length === 0 ? (
            <EmptyState
              icon={<Flask size={28} weight="light" className="text-muted-foreground" />}
              title="No research yet"
              body="Start with a question, even a rough one. The agent helps you scope it, then finds and screens the papers."
            >
              <Button size="sm" onClick={newTopic}>New research</Button>
            </EmptyState>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2" aria-label="Research topics">
              {topics.map((t) => <TopicCard key={t.name} topic={t} />)}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

/** The supervisor's line on a card: when you last checked in and what's open. */
function supervisionLine(topic: TopicSummary): string {
  const sup = topic.supervision;
  if (!sup) return "No supervision yet";
  const last = sup.checkIns[0];
  const since = last ? daysBetween(last.date, today()) : null;
  const open = sup.actions.filter((a) => !a.done).length;
  const checked = since == null ? "No check-ins yet" : `Checked in ${relativeDays(-since)}`;
  return open ? `${checked} · ${open} open ${open === 1 ? "action" : "actions"}` : checked;
}

function TopicCard({ topic }: { topic: TopicSummary }) {
  const c = topic.counts;
  return (
    <li>
      <Link
        to={topicHref(topic.name)}
        data-tab-href={topicHref(topic.name)}
        className="flex h-full min-h-[88px] flex-col gap-1.5 rounded-xl border border-border bg-card px-4 py-3.5 outline-none transition-colors hover:bg-accent/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25"
      >
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-foreground">{topic.name}</span>
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
            {kindLabel(topic.brief.kind)}
          </span>
        </span>
        {topic.brief.question && (
          <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">{topic.brief.question}</span>
        )}
        <span className="mt-auto pt-1 text-[12px] tabular-nums text-muted-foreground">
          {c.total === 0 ? "No sources yet" : `${c.total} sources · ${c.included} included · ${c.candidate} to screen`}
          <span className="block">{supervisionLine(topic)}</span>
        </span>
      </Link>
    </li>
  );
}
