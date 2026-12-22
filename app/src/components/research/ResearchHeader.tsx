import { PageHeader, PaneTrail, useInSidePanel } from "@/components/tabs/PaneHeader";
import { SideNavCollapseToggle } from "@/components/ui/layout/SideNav";
import { useResearchOutlet } from "@/layouts/ResearchLayout";
import { RESEARCH_HREF } from "@/lib/research/paths";

/** A Research page's 48px header row: the nav column's toggle (none in the
 *  side panel), then the trail. A topic's trail starts at Research. */
export function ResearchHeader({ title, meta, inTopic = false }: { title: string; meta?: string | null; inTopic?: boolean }) {
  const { panel } = useResearchOutlet();
  const inSide = useInSidePanel();
  return (
    <PageHeader>
      <PaneTrail
        lead={!inSide ? <SideNavCollapseToggle panel={panel} /> : undefined}
        parents={inTopic ? [{ label: "Research", href: RESEARCH_HREF }] : []}
        shrinkParents
        title={title}
        meta={meta}
      />
    </PageHeader>
  );
}
