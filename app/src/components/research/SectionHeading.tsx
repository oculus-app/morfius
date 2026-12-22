import type { ReactNode } from "react";

/** A topic page section's title, an optional count beside it, a one-line
 *  hint under it, and its actions at the right (wrapping under on a narrow
 *  pane). */
export function SectionHeading({
  id,
  title,
  meta,
  hint,
  actions,
}: {
  id: string;
  title: string;
  meta?: string | null;
  hint?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0 max-w-3xl space-y-0.5">
        <h3 id={id} className="flex items-baseline gap-2 text-[15px] font-semibold text-foreground">
          {title}
          {meta && <span className="text-[12px] font-normal tabular-nums text-muted-foreground">{meta}</span>}
        </h3>
        {hint && <p className="text-[12.5px] text-muted-foreground">{hint}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
