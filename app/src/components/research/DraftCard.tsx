import { ChalkboardTeacher, FileText, Hash, Quotes, SealCheck, SealWarning, Warning } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { fmtAgo } from "@/lib/format/format";
import { openLibraryPath } from "@/lib/files/openFile";
import { issueWords, type CitationIssue, type DraftCheck, type IssueKind } from "@/lib/research/citations";
import { fixCitationsPrompt, numbersPrompt, reviewDraftPrompt, supportPrompt } from "@/lib/research/prompts";
import type { DraftInfo } from "@/lib/research/topics";

interface KeyProblems {
  key: string;
  kinds: IssueKind[];
  lines: number[];
  suggestion: string | null;
}

/** Issues come worst first; one entry per key keeps that order. */
function byKey(issues: readonly CitationIssue[]): KeyProblems[] {
  const out = new Map<string, KeyProblems>();
  for (const i of issues) {
    const at = out.get(i.key);
    if (at) at.kinds.push(i.kind);
    else out.set(i.key, { key: i.key, kinds: [i.kind], lines: i.lines, suggestion: i.suggestion });
  }
  return [...out.values()];
}

/**
 * One draft: its name and where it is, the citation check (each problem key
 * with what's wrong and on which lines), and what to ask about it: fix the
 * citations, the supervisor's feedback, sources for unsupported claims, and
 * every number traced to the project's files. Open shows it beside the page.
 */
export function DraftCard({ draft, at, onChat }: { draft: DraftInfo; at: string; onChat: (prompt: string) => void }) {
  const c = draft.check;
  const problems = byKey(c.issues);
  const titleId = `draft-${draft.path}`;
  return (
    <li aria-labelledby={titleId} className="space-y-3 rounded-xl border border-border bg-card px-4 py-3.5">
      <div className="flex items-start gap-3">
        <FileText size={18} className="mt-0.5 shrink-0 text-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <h4 id={titleId} className="truncate text-[14px] font-medium text-foreground">{draft.title}</h4>
          <p className="truncate text-[12px] text-muted-foreground">
            {at}
            {draft.modified ? ` · edited ${fmtAgo(draft.modified)}` : ""}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => openLibraryPath(draft.path)}>Open</Button>
      </div>

      <CheckLine check={c} problems={problems.length} />
      {problems.length > 0 && (
        <ul aria-label="Citation problems" className="space-y-1">
          {problems.map((p) => (
            <li key={p.key} className="flex items-start gap-2 text-[12.5px] leading-snug">
              <Warning size={13} weight="bold" className="mt-[3px] shrink-0 text-warning" aria-hidden />
              <span data-selectable>
                <span className="font-medium text-foreground">{p.key}</span>{" "}
                <span className="text-muted-foreground">
                  {p.kinds.map(issueWords).join(", ")}
                  {p.lines.length > 0 && ` · line ${p.lines.join(", ")}`}
                  {p.suggestion && ` · did you mean ${p.suggestion}?`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {c.unread.length > 0 && (
        <p data-selectable className="text-[12px] text-muted-foreground">
          Cited without a reading note: {c.unread.join(", ")}. Hold those claims against the papers.
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {c.issues.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => onChat(fixCitationsPrompt(draft.path, c.issues))}>
            Fix citations
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => onChat(reviewDraftPrompt(draft.path))}>
          <ChalkboardTeacher />
          Get feedback
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onChat(supportPrompt(draft.path))}>
          <Quotes />
          Find citations for claims
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onChat(numbersPrompt(draft.path))}>
          <Hash />
          Check numbers
        </Button>
      </div>
    </li>
  );
}

function CheckLine({ check, problems }: { check: DraftCheck; problems: number }) {
  if (check.citations === 0) {
    return <p className="text-[12.5px] text-muted-foreground">No citations yet.</p>;
  }
  const cited = `${check.citations} ${check.citations === 1 ? "citation" : "citations"} of ${check.keys.length} ${check.keys.length === 1 ? "source" : "sources"}`;
  return problems === 0 ? (
    <p className="flex items-center gap-1.5 text-[12.5px] text-success">
      <SealCheck size={14} weight="fill" aria-hidden />
      {cited}, all verified and in the sources table
    </p>
  ) : (
    <p className="flex items-center gap-1.5 text-[12.5px] text-warning">
      <SealWarning size={14} weight="fill" aria-hidden />
      {cited}: {problems === 1 ? "1 key to fix" : `${problems} keys to fix`}
    </p>
  );
}
