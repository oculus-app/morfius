import { useId, useState } from "react";
import { CaretRight } from "@phosphor-icons/react";
import { DataFlowDetail } from "@/components/privacy/DataFlowList";
import { Fold } from "@/components/ui/Fold";
import { DATA_FLOWS, type DataFlow } from "@/lib/privacy/dataFlows";
import { cn } from "@/lib/utils";

/** Narrow, a row stacks under the service's name. */
const COLS =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 @lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.2fr)_4.5rem]";

/** Settings → About & Licenses: one row per service, its full wording opening
 *  beneath. */
export function DataFlowTable() {
  return (
    <div className="@container">
      <div aria-hidden className={cn(COLS, "hidden border-b border-border-subtle pb-2 text-xs text-muted-foreground @lg:grid")}>
        <span className="pl-[17px]">Service</span>
        <span>What is sent</span>
        <span>When</span>
      </div>
      <ul className="divide-y divide-border-subtle">
        {DATA_FLOWS.map((flow) => (
          <FlowRow key={flow.service} flow={flow} />
        ))}
      </ul>
    </div>
  );
}

function FlowRow({ flow }: { flow: DataFlow }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { brief } = flow;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={cn(COLS, "w-full cursor-pointer items-center py-2.5 text-left text-xs outline-none hover:bg-surface/60 focus-visible:ring-2 focus-visible:ring-ring/50")}
      >
        <span className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
          <CaretRight size={11} aria-hidden className={cn("shrink-0 text-muted-foreground transition-transform will-change-transform", open && "rotate-90")} />
          {brief.service ?? flow.service}
        </span>
        <span className="min-w-0 text-foreground @max-lg:col-span-2 @max-lg:row-start-2 @max-lg:pl-[17px]">{brief.what}</span>
        <span className="min-w-0 text-muted-foreground @max-lg:col-span-2 @max-lg:row-start-3 @max-lg:pl-[17px]">{brief.when}</span>
        <span className="text-right text-muted-foreground @max-lg:col-start-2 @max-lg:row-start-1">{brief.need}</span>
      </button>
      <Fold open={open}>
        <div id={id} data-selectable className="mb-2.5 rounded-lg bg-surface px-3 py-2.5">
          <DataFlowDetail flow={flow} />
        </div>
      </Fold>
    </li>
  );
}
