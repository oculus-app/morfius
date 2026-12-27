import { useMemo, useState } from "react";
import { Stack } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { SubjectLoading, SubjectPage, SubjectEmpty, RunSyncButton } from "@/components/subjects/SubjectPage";
import { useSubjectFiles } from "@/hooks/data/useSubjectFiles";
import { useModuleTocs } from "@/hooks/data/useModuleTocs";
import { useSubject } from "@/layouts/SubjectLayout";
import { ModuleCard } from "./modules/ModuleCard";

/**
 * The Canvas modules page, rebuilt: one collapsible card per module, its items
 * grouped under the SubHeaders Canvas puts between them. Rows open in the
 * side panel.
 */
export default function SubjectModulesPage() {
  const subject = useSubject();
  const { files, byCategory, loading: filesLoading } = useSubjectFiles(subject.id);
  const modules = useModuleTocs(byCategory.module, filesLoading);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const toggle = (relPath: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(relPath)) next.add(relPath);
      return next;
    });

  const allCollapsed = useMemo(
    () => modules != null && modules.length > 0 && collapsed.size === modules.length,
    [collapsed, modules],
  );

  if (modules == null) {
    return <SubjectLoading count={3} rowClassName="h-28" spacing="space-y-3" />;
  }

  if (modules.length === 0) {
    return (
      <SubjectEmpty icon={<Stack size={24} className="text-muted-foreground/40" />} title="No modules yet. Sync this subject to bring them in.">
        <RunSyncButton />
      </SubjectEmpty>
    );
  }

  return (
    <SubjectPage>
      <div className="mb-3 flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-[11px] text-muted-foreground"
          onClick={() =>
            setCollapsed(
              allCollapsed ? new Set() : new Set(modules.map((m) => m.relPath)),
            )
          }
        >
          {allCollapsed ? "Expand all" : "Collapse all"}
        </Button>
      </div>

      <div>
        {modules.map((mod) => (
          <ModuleCard
            key={mod.relPath}
            module={mod}
            subject={subject}
            files={files}
            open={!collapsed.has(mod.relPath)}
            onToggle={() => toggle(mod.relPath)}
          />
        ))}
      </div>
    </SubjectPage>
  );
}
