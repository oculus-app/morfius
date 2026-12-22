import { useEffect, useState } from "react";
import { Outlet, useOutletContext } from "react-router-dom";

import { NewTopicDialog } from "@/components/research/NewTopicDialog";
import { ResearchNav } from "@/components/research/ResearchNav";
import { RESEARCH_NAV_PANEL } from "@/components/research/panel";
import { useInSidePanel } from "@/components/tabs/PaneHeader";
import { SideNavShell } from "@/components/ui/layout/SideNavShell";
import { useSideNavPanel } from "@/hooks/ui/useSideNavPanel";
import { DRIVE_CHANGED_EVENT } from "@/lib/drive/listing";
import { useResearchStore } from "@/stores/research/researchStore";

export interface ResearchOutlet {
  panel: ReturnType<typeof useSideNavPanel>;
  /** Opens the New research dialog. */
  newTopic: () => void;
}

/**
 * Everything under /research: the nav column (New research, the topics)
 * beside the page, and the one New research dialog both the column and the
 * index open. The topic list is read here and again whenever Drive changes,
 * since a topic is a folder anyone may add to.
 */
export default function ResearchLayout() {
  const panel = useSideNavPanel(RESEARCH_NAV_PANEL);
  const inSide = useInSidePanel();
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const reload = () => void useResearchStore.getState().reload();
    reload();
    window.addEventListener(DRIVE_CHANGED_EVENT, reload);
    return () => window.removeEventListener(DRIVE_CHANGED_EVENT, reload);
  }, []);

  const outlet: ResearchOutlet = { panel, newTopic: () => setCreating(true) };
  const page = (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <Outlet context={outlet} />
    </div>
  );
  return (
    <>
      {inSide ? page : (
        <SideNavShell panel={panel} nav={<ResearchNav panel={panel} onNew={outlet.newTopic} />}>
          {page}
        </SideNavShell>
      )}
      <NewTopicDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

export function useResearchOutlet(): ResearchOutlet {
  return useOutletContext<ResearchOutlet>();
}
