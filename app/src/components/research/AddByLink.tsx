import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/**
 * Papers the student already has a pointer to — arXiv ids, DOIs, links, one
 * per line — handed to the agent to resolve, verify and add as candidates.
 * Nothing is added from here: the agent writes the rows from what the
 * databases return.
 */
export function AddByLink({ onAdd, onCancel }: { onAdd: (links: string) => void; onCancel: () => void }) {
  const id = useId();
  const [links, setLinks] = useState("");
  const ready = links.trim() !== "";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) onAdd(links);
  };
  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-border px-4 py-3">
      <label htmlFor={id} className="block text-[13px] text-foreground">
        Papers to add
        <span className="block text-[12px] text-muted-foreground">arXiv ids, DOIs or links, one per line. The agent resolves and verifies each one.</span>
      </label>
      <Textarea
        id={id}
        autoFocus
        rows={3}
        value={links}
        onChange={(e) => setLinks(e.target.value)}
        placeholder={"2005.11401\n10.1145/3626772.3657707\nhttps://openreview.net/forum?id=…"}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="sm" disabled={!ready}>Add with the agent</Button>
      </div>
    </form>
  );
}
