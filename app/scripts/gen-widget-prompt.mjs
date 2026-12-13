// Bun evaluates the component schemas; browser globals are not used by the printer.
import { writeFileSync } from "node:fs";
for (const name of ["window", "document"]) {
  globalThis[name] ??= Object.assign(new EventTarget(), {
    documentElement: { style: {} },
  });
}
const { generateMorfiusUiPrompt, MORFIUS_UI_SKILL_FRONTMATTER } = await import(
  "../src/components/markdown/openui/prompt.ts"
);
const path = new URL(
  "../src-tauri/templates/skills/morfius-ui/SKILL.md",
  import.meta.url,
);
writeFileSync(
  path,
  `${MORFIUS_UI_SKILL_FRONTMATTER}\n\n# Chat widgets and proposal cards\n\n${generateMorfiusUiPrompt()}\n`,
);
console.log("[docs] refreshed morfius-ui signatures and examples");
