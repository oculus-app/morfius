import { DATA_FLOWS, type DataFlow } from "@/lib/privacy/dataFlows";
import { cn } from "@/lib/utils";

/** One service in full: who, which hosts, what and when. */
export function DataFlowDetail({ flow }: { flow: DataFlow }) {
  return (
    <>
      <p className="text-[13px] font-medium text-foreground">
        {flow.service}
        <span className="ml-1.5 font-normal text-muted-foreground">· {flow.hosts}</span>
      </p>
      <p className="mt-0.5 text-xs/relaxed text-muted-foreground">
        {flow.what} <span className="text-foreground/80">{flow.when}</span>
      </p>
    </>
  );
}

/** `DATA_FLOWS` as a divided list, for onboarding's summary. */
export function DataFlowList({ className }: { className?: string }) {
  return (
    <ul className={cn("divide-y divide-border-subtle", className)}>
      {DATA_FLOWS.map((flow) => (
        <li key={flow.service} className="py-2.5 first:pt-0 last:pb-0">
          <DataFlowDetail flow={flow} />
        </li>
      ))}
    </ul>
  );
}
