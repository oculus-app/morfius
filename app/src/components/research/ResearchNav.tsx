import { BookOpenText, Flask, Plus, SquaresFour } from "@phosphor-icons/react";

import { ResizeHandle } from "@/components/ui/layout/ResizeHandle";
import {
  SIDE_NAV_FOLDS,
  SIDE_NAV_ROW,
  SIDE_NAV_ROW_IDLE,
  SideNav,
  SideNavGroupLabel,
  SideNavHeading,
  SideNavLink,
} from "@/components/ui/layout/SideNav";
import type { useSideNavPanel } from "@/hooks/ui/useSideNavPanel";
import { RESEARCH_HREF, topicHref } from "@/lib/research/paths";
import { cn } from "@/lib/utils";
import { useResearchStore } from "@/stores/research/researchStore";

/**
 * Research's nav column: New research, All topics, then a row per topic,
 * most recently changed first.
 */
export function ResearchNav({ panel, onNew }: { panel: ReturnType<typeof useSideNavPanel>; onNew: () => void }) {
  const { collapsed } = panel;
  const topics = useResearchStore((s) => s.topics);

  return (
    <>
      <SideNav
        aria-label="Research"
        width={panel.width}
        collapsed={collapsed}
        animate={panel.animate}
        header={<SideNavHeading icon={Flask}>Research</SideNavHeading>}
      >
        <button type="button" data-side-nav-close onClick={onNew} className={cn(SIDE_NAV_ROW, SIDE_NAV_ROW_IDLE, "cursor-pointer")}>
          <Plus size={16} className="shrink-0" />
          <span className={cn("min-w-0 flex-1 truncate text-left", SIDE_NAV_FOLDS)}>New research</span>
        </button>
        <SideNavLink to={RESEARCH_HREF} end icon={SquaresFour} label="All topics" />
        {topics.length > 0 && (
          <div className="mt-4">
            <SideNavGroupLabel>Topics</SideNavGroupLabel>
            {topics.map((t) => (
              <SideNavLink key={t.name} to={topicHref(t.name)} icon={BookOpenText} label={t.name} />
            ))}
          </div>
        )}
      </SideNav>
      {!collapsed && (
        <ResizeHandle
          onMouseDown={panel.onMouseDown}
          dragging={panel.dragging}
          label="Resize Research sidebar"
          className="-mx-0.5"
        />
      )}
    </>
  );
}
