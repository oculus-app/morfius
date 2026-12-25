import { Navigate } from "react-router-dom";
import { BookOpen } from "@phosphor-icons/react";
import { SUBJECT_NAV_PANEL, SubjectNavSkeleton } from "@/components/subjects/SubjectNav";
import { SubjectEmpty, RunSyncButton } from "@/components/subjects/SubjectPage";
import { useSubjects } from "@/hooks/data/useSubjects";
import { useSideNavPanel } from "@/hooks/ui/useSideNavPanel";
import { SideNavShell } from "@/components/ui/layout/SideNavShell";
import { lastSubjectId } from "@/layouts/SubjectLayout";

/**
 * `/subjects` has no page of its own: it opens the last subject a pane showed,
 * else the first current subject, else the first past one. Only with nothing
 * synced does it render, to point at Sync.
 */
export default function SubjectsRedirect() {
  const { subjects, current, past, loading } = useSubjects();
  const panel = useSideNavPanel(SUBJECT_NAV_PANEL);

  // The shape SubjectLayout loads with, so the hand-off doesn't flash.
  if (loading) {
    return (
      <SideNavShell panel={panel} nav={<SubjectNavSkeleton panel={panel} />}><div /></SideNavShell>
    );
  }

  const last = lastSubjectId();
  const target = subjects.find((s) => s.id === last) ?? current[0] ?? past[0];
  if (target) return <Navigate to={`/subjects/${target.id}`} replace />;

  return (
    <SubjectEmpty icon={<BookOpen size={24} className="text-muted-foreground/40" />} title="No subjects yet. Run a sync to bring them in.">
      <RunSyncButton />
    </SubjectEmpty>
  );
}
