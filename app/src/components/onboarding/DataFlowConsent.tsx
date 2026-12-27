import { useId, useState } from "react";
import { CaretDown, ShieldCheck } from "@phosphor-icons/react";
import { DataFlowList } from "@/components/privacy/DataFlowList";
import { Checkbox } from "@/components/ui/checkbox";
import { Fold } from "@/components/ui/Fold";
import {
  ACADEMIC_INTEGRITY,
  AGE_REQUIREMENT,
  COURSE_MATERIALS,
  DATA_FLOWS,
  NO_OCULUS_SERVER,
  TERMS,
  WHEN_USED,
} from "@/lib/privacy/dataFlows";
import { cn } from "@/lib/utils";

/**
 * Welcome's data summary (docs/onboarding.md): where the library's data goes,
 * every service by name with the detail one click away, the academic-integrity
 * rules, the warning about course materials, the age requirement and the
 * licence terms.
 */
export function DataFlowSummary() {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const listId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="rounded-xl border border-border-subtle bg-surface/60 p-4"
    >
      <div className="flex items-start gap-3">
        <ShieldCheck size={20} weight="duotone" className="mt-0.5 shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-[13px] font-semibold text-foreground">
            Your data, and your university's rules
          </h2>
          <p className="mt-1 text-xs/relaxed text-muted-foreground">
            {NO_OCULUS_SERVER} They are: {DATA_FLOWS.map((f) => f.service).join(", ")}.
          </p>
          <p className="mt-2 text-xs/relaxed text-muted-foreground">{WHEN_USED}</p>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((v) => !v)}
            className="mt-1.5 inline-flex min-h-8 items-center gap-1 rounded-full text-xs font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {open ? "Hide what each receives" : "See what each receives"}
            <CaretDown size={12} weight="bold" className={cn("transition-transform", open && "rotate-180")} />
          </button>
          <Fold open={open} className="pt-2">
            <div id={listId} className="max-h-64 overflow-y-auto rounded-lg border border-border-subtle bg-card px-3 py-2.5">
              <DataFlowList />
            </div>
          </Fold>
          <p className="mt-3 text-xs/relaxed text-muted-foreground">{ACADEMIC_INTEGRITY}</p>
          <p className="mt-2 text-xs/relaxed text-foreground">{COURSE_MATERIALS}</p>
          <p className="mt-2 text-xs/relaxed text-foreground">{AGE_REQUIREMENT}</p>
          <p className="mt-2 text-xs/relaxed text-muted-foreground">{TERMS}</p>
        </div>
      </div>
    </section>
  );
}

/** The acknowledgment that sits beside Get started. Ticking it is what lets
 *  setup start, and it starts unticked. */
export function DataFlowAcknowledgment({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 items-start gap-2.5">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        className="mt-0.5"
      />
      <label htmlFor={id} className="text-xs/relaxed text-foreground">
        I am 18 or older. I understand where my data goes, I accept Morfius's terms, and I'll use
        it within my university's IT and academic-integrity rules, including any rule on
        uploading course materials to AI services.
      </label>
    </div>
  );
}
