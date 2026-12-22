import { useEffect, useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { driveErrorText } from "@/lib/drive/commands";
import { openLibraryPath } from "@/lib/files/openFile";
import { createDraft } from "@/lib/research/topics";

/** New draft: a title, then `Drafts/<title>.md` is made and opened beside the
 *  page. Errors show inline; nothing is written on Cancel. */
export function NewDraftDialog({
  topic,
  open,
  onOpenChange,
  onCreated,
}: {
  topic: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const ids = { title: useId(), error: useId() };
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) return;
    setTitle("");
    setSaving(false);
    setError(null);
  }, [open]);

  const ready = title.trim() !== "" && !saving;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setSaving(true);
    setError(null);
    createDraft(topic, title)
      .then((path) => {
        onOpenChange(false);
        onCreated();
        openLibraryPath(path);
      })
      .catch((err) => {
        setError(driveErrorText(err));
        setSaving(false);
      });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New draft</DialogTitle>
          <DialogDescription>
            A Markdown file in the topic's Drafts folder: a report, a chapter or a section. Its citations are checked as you write.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" aria-describedby={error ? ids.error : undefined}>
          <div>
            <label htmlFor={ids.title} className="mb-1 block text-xs text-foreground">Title</label>
            <Input
              id={ids.title}
              autoFocus
              autoComplete="off"
              value={title}
              disabled={saving}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Methods: evaluation design"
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
