import { describe, expect, test } from "bun:test";
import { builtInSkill, scoreSkill, skillText } from "@/lib/harness/skills";

describe("built-in skills", () => {
  test("show a short name and the product's name, and keep their typed name", () => {
    const shown = builtInSkill("oculus-tutor", "Teaches one topic in your Oculus chat with `oculus read`.");
    expect(shown).toEqual({ title: "Tutor", description: "Teaches one topic in your Morfius chat with `oculus read`." });
    expect(skillText("oculus-tutor")).toBe("/oculus-tutor");
  });

  test("another skill is left as it is, and both names find a built-in", () => {
    expect(builtInSkill("flashcards", "x")).toBeNull();
    const skill = { name: "oculus-tutor", description: "", path: "", source: "oculus" as const, userInvocable: true };
    expect(scoreSkill(skill, "tutor")).not.toBeNull();
    expect(scoreSkill(skill, "oculus")).not.toBeNull();
  });
});
