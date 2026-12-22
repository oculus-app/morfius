import { describe, expect, test } from "bun:test";
import { briefText, parseBrief } from "@/lib/research/brief";
import { countLedger } from "@/lib/research/ledger";
import { parseTopicRoute, topicFolderName, topicHref } from "@/lib/research/paths";
import {
  addPapersPrompt,
  checkInPrompt,
  critiquePrompt,
  fixCitationsPrompt,
  meetingPrompt,
  nextStepPrompt,
  radarPrompt,
  reviewDraftPrompt,
  startSupervisionPrompt,
} from "@/lib/research/prompts";
import { nextStage, stagePrompt, topicStages, type TopicFacts } from "@/lib/research/stages";
import { dropFolder } from "@/lib/research/topics";

const facts = (over: Partial<TopicFacts> = {}): TopicFacts => ({
  briefFilled: false,
  counts: countLedger([]),
  hasLog: false,
  notes: 0,
  hasMatrix: false,
  hasGaps: false,
  hasReview: false,
  ...over,
});

describe("brief", () => {
  test("round-trips the frontmatter, quoting a question YAML would misread", () => {
    const text = briefText("RAG", { question: "Does RAG help: yes or no?", kind: "field-survey", created: "2026-12-18" }, "I read the RAG paper.");
    expect(parseBrief(text)).toEqual({ question: "Does RAG help: yes or no?", kind: "field-survey", created: "2026-12-18" });
    expect(text).toContain("# RAG");
    expect(text).toContain("I read the RAG paper.");
  });

  test("an unknown kind reads as a literature review; no frontmatter reads empty", () => {
    expect(parseBrief("---\nkind: novel\n---\n").kind).toBe("literature-review");
    expect(parseBrief("# just a heading").question).toBe("");
  });
});

describe("paths", () => {
  test("a title becomes a safe folder name", () => {
    expect(topicFolderName("  RAG / hallucination: a review?  ")).toBe("RAG hallucination a review");
    expect(topicFolderName("...hidden")).toBe("hidden");
    expect(topicFolderName("///")).toBe("");
  });

  test("a topic's route round-trips its name", () => {
    expect(parseTopicRoute(topicHref("LLMs & citations"))).toBe("LLMs & citations");
    expect(parseTopicRoute("/research")).toBeNull();
  });
});

describe("stages", () => {
  test("a new topic starts at Scope", () => {
    const stages = topicStages(facts());
    expect(stages.map((s) => s.state)).toEqual(["todo", "todo", "todo", "todo", "todo", "todo"]);
    expect(nextStage(stages)?.id).toBe("scope");
  });

  test("candidates left to screen keep Screen under way and next", () => {
    const counts = { total: 14, candidate: 4, included: 6, excluded: 4, verified: 12 };
    const stages = topicStages(facts({ briefFilled: true, counts, hasLog: true, notes: 2 }));
    expect(stages.find((s) => s.id === "search")?.state).toBe("done");
    expect(stages.find((s) => s.id === "screen")).toMatchObject({ state: "started", detail: "6 in · 4 out · 4 to screen" });
    expect(stages.find((s) => s.id === "read")).toMatchObject({ state: "started", detail: "2/6 read" });
    expect(nextStage(stages)?.id).toBe("screen");
  });

  test("a stage's prompt names the folder as a mention", () => {
    expect(stagePrompt("search", "Research/RAG")).toContain("`Research/RAG/`");
  });
});

describe("prompts", () => {
  const folder = "Research/Retrieval eval";

  test("a research project's Write stage drafts related work against the project", () => {
    expect(stagePrompt("write", folder, "research-project")).toContain("set against my project in Project/");
    expect(stagePrompt("write", folder, "literature-review")).not.toContain("Project/");
  });

  test("supervisor prompts name the topic as a mention", () => {
    for (const prompt of [startSupervisionPrompt(folder), checkInPrompt(folder), nextStepPrompt(folder), critiquePrompt(folder), meetingPrompt(folder), radarPrompt(folder)]) {
      expect(prompt).toContain("`Research/Retrieval eval/`");
    }
  });

  test("a draft prompt names the draft, and the fix prompt lists each problem", () => {
    const draft = "Research/Retrieval eval/Drafts/Methods.md";
    expect(reviewDraftPrompt(draft)).toContain(`\`${draft}\``);
    const prompt = fixCitationsPrompt(draft, [{ key: "lee2023judge", kind: "unverified", lines: [4, 9], suggestion: null }]);
    expect(prompt).toContain("- `lee2023judge` (lines 4, 9) isn't verified");
  });

  test("links to add are passed through trimmed", () => {
    expect(addPapersPrompt(folder, "\n2005.11401\n10.1145/1 \n")).toEndWith(":\n2005.11401\n10.1145/1");
  });
});

describe("dropFolder", () => {
  test("PDFs are sources; everything else is the student's project", () => {
    expect(["a/Paper.PDF", "b/spec.md", "c/metrics.json", "digest.txt"].map(dropFolder)).toEqual(["Sources", "Project", "Project", "Project"]);
  });
});
