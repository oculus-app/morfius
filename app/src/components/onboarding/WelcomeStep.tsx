import { acknowledgeDataFlows, useOnboardingStore } from "@/stores/shell/onboardingStore";
import { DataFlowAcknowledgment, DataFlowSummary } from "./DataFlowConsent";
import { SETUP_STEPS, STEP_META } from "./stepMeta";
import { StepFrame } from "./StepFrame";
import type { StepProps } from "./types";

/** The first step: what Morfius does, the data summary and the steps ahead,
 *  with the acknowledgment Get started waits for pinned beside it. */
export function WelcomeStep({ onNext }: StepProps) {
  const acknowledged = useOnboardingStore((s) => s.acknowledgedAt !== null);
  return (
    <StepFrame
      title="Welcome to Morfius"
      description="Morfius syncs your Canvas subjects, Ed threads and lecture recordings into one library on your computer, and a coding agent answers questions from it. Setup takes a few minutes."
      hero={<img src="/oculus-mark.svg" alt="" draggable={false} className="size-11 rounded-[22.5%] shadow-md" />}
      onNext={onNext}
      nextLabel="Get started"
      nextDisabled={!acknowledged}
      footerStart={<DataFlowAcknowledgment checked={acknowledged} onCheckedChange={acknowledgeDataFlows} />}
    >
      <DataFlowSummary />
      <ul className="space-y-1 text-center text-xs/relaxed text-muted-foreground">
        {SETUP_STEPS.map((step) => (
          <li key={step}>
            <span className="font-medium text-foreground">{STEP_META[step].label}</span> · {STEP_META[step].blurb}
          </li>
        ))}
      </ul>
    </StepFrame>
  );
}
