import { useEffect, useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { driveErrorText } from "@/lib/drive/commands";
import { TOPIC_KINDS, type TopicKind } from "@/lib/research/brief";
import { topicFolderName, topicHref } from "@/lib/research/paths";
import { createTopic, TopicExistsError } from "@/lib/research/topics";
import { cn } from "@/lib/utils";
import { useResearchStore } from "@/stores/research/researchStore";

/**
 * New research: a name (the folder's), the question, what kind of work it is
 * and, optionally, what the student already knows. Creating makes the folder
 * with its brief and an empty sources table, then opens the topic's page.
 * Errors show inline; nothing is written on Cancel.
 */
export function NewTopicDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const ids = { name: useId(), question: useId(), kind: useId(), context: useId(), error: useId() };
  const [name, setName] = useState("");
  const [question, setQuestion] = useState("");
  const [kind, setKind] = useState<TopicKind>("literature-review");
  const [context, setContext] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) return;
    setName("");
    setQuestion("");
    setKind("literature-review");
    setContext("");
    setError(null);
    setSaving(false);
  }, [open]);

  const folder = topicFolderName(name);
  const ready = folder !== "" && question.trim() !== "" && !saving;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setSaving(true);
    setError(null);
    createTopic({ title: name, question, kind, context })
      .then(async (made) => {
        await useResearchStore.getState().reload();
        onOpenChange(false);
        navigate(topicHref(made));
      })
      .catch((err) => {
        setError(err instanceof TopicExistsError ? err.message : driveErrorText(err));
        setSaving(false);
      });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New research</DialogTitle>
          <DialogDescription>
            A folder in My Drive for its papers, notes and drafts, with a research agent to work through it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" aria-describedby={error ? ids.error : undefined}>
          <div>
            <label htmlFor={ids.name} className="mb-1 block text-xs text-foreground">Name</label>
            <Input
              id={ids.name}
              autoFocus
              autoComplete="off"
              value={name}
              disabled={saving}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Retrieval and hallucination"
            />
            {name.trim() && folder !== name.trim() && (
              <span className="mt-1 block text-[11px] text-muted-foreground">
                {folder ? `Saved as Research/${folder}` : "Use letters or numbers"}
              </span>
            )}
          </div>

          <div>
            <label htmlFor={ids.question} className="mb-1 block text-xs text-foreground">Research question</label>
            <Textarea
              id={ids.question}
              value={question}
              disabled={saving}
              rows={2}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="How does retrieval augmentation change hallucination rates in open-domain QA?"
            />
            <span className="mt-1 block text-[11px] text-muted-foreground">
              A rough one is fine: the agent helps you sharpen it first.
            </span>
          </div>

          <fieldset>
            <legend id={ids.kind} className="mb-1.5 block text-xs text-foreground">Kind</legend>
            <div
              role="radiogroup"
              aria-labelledby={ids.kind}
              className="grid gap-2 sm:grid-cols-3"
              onKeyDown={(e) => {
                const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                const at = TOPIC_KINDS.findIndex((k) => k.value === kind);
                const next = (at + step + TOPIC_KINDS.length) % TOPIC_KINDS.length;
                setKind(TOPIC_KINDS[next].value);
                e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")[next]?.focus();
              }}
            >
              {TOPIC_KINDS.map((k) => {
                const on = k.value === kind;
                return (
                  <button
                    key={k.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={on ? 0 : -1}
                    disabled={saving}
                    onClick={() => setKind(k.value)}
                    className={cn(
                      "min-h-11 rounded-lg border px-3 py-2 text-left transition-colors outline-none",
                      "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25",
                      on ? "border-brand/50 bg-brand-muted" : "border-input hover:bg-accent",
                    )}
                  >
                    <span className={cn("block text-[13px] font-medium", on ? "text-brand" : "text-foreground")}>{k.label}</span>
                    <span className="block text-[11px] leading-snug text-muted-foreground">{k.hint}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor={ids.context} className="mb-1 block text-xs text-foreground">
              What you already know <span className="text-muted-foreground">(optional)</span>
            </label>
            <Textarea
              id={ids.context}
              value={context}
              disabled={saving}
              rows={3}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Papers you've read, your field, a deadline, what it's for…"
            />
          </div>

          {error && (
            <p id={ids.error} role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!ready}>
              {saving ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
