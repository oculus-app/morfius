import { Info, Warning, WarningOctagon } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";

import { RISK_LEVELS, type Risk, type RiskLevel } from "@/lib/research/supervision";
import { cn } from "@/lib/utils";

const LEVEL: Record<RiskLevel, { label: string; icon: Icon; tone: string }> = {
  high: { label: "High", icon: WarningOctagon, tone: "border-destructive/30 text-destructive" },
  medium: { label: "Medium", icon: Warning, tone: "border-warning/30 text-warning" },
  low: { label: "Low", icon: Info, tone: "border-border text-muted-foreground" },
};

/** The open risks, worst first: a severity chip (icon and word), the risk,
 *  and the plan against it. Settled ones are counted, not listed. */
export function RisksList({ risks }: { risks: readonly Risk[] }) {
  const open = risks
    .filter((r) => r.status === "open")
    .sort((a, b) => RISK_LEVELS.indexOf(a.severity) - RISK_LEVELS.indexOf(b.severity));
  const settled = risks.length - open.length;

  return (
    <div className="space-y-2">
      {open.length === 0 ? (
        <p className="text-[12.5px] text-muted-foreground">
          {risks.length ? "No open risks." : "No risks noted yet. Ask for a critique of your method to find them."}
        </p>
      ) : (
        <ul aria-label="Open risks" className="space-y-2.5">
          {open.map((r, i) => {
            const level = LEVEL[r.severity];
            const LevelIcon = level.icon;
            return (
              <li key={`${i}:${r.risk}`} className="flex items-start gap-2.5">
                <span
                  className={cn(
                    "mt-px inline-flex h-5 w-[74px] shrink-0 items-center gap-1 rounded-full border px-1.5 text-[11px] font-medium",
                    level.tone,
                  )}
                >
                  <LevelIcon size={12} weight="bold" aria-hidden />
                  {level.label}
                </span>
                <div data-selectable className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-[13px] leading-snug text-foreground">{r.risk}</p>
                  {r.mitigation && <p className="text-[12px] leading-snug text-muted-foreground">Plan: {r.mitigation}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {settled > 0 && (
        <p className="text-[12px] text-muted-foreground">
          {settled === 1 ? "1 risk settled" : `${settled} risks settled`} (mitigated, accepted or closed)
        </p>
      )}
    </div>
  );
}
