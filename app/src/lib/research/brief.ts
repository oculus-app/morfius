/**
 * `brief.md`: a topic's question and scope. The app writes it when the topic
 * is made, frontmatter first, and reads only the frontmatter back; the agent
 * refines the headings under it (`morfius-research`).
 */

export const TOPIC_KINDS = [
  { value: "literature-review", label: "Literature review", hint: "Map and synthesise what is known" },
  { value: "research-project", label: "Research project", hint: "Find a gap and plan a study" },
  { value: "field-survey", label: "Field survey", hint: "Get oriented in an unfamiliar area" },
] as const;
export type TopicKind = (typeof TOPIC_KINDS)[number]["value"];

export interface Brief {
  question: string;
  kind: TopicKind;
  created: string;
}

export const kindLabel = (kind: TopicKind) => TOPIC_KINDS.find((k) => k.value === kind)?.label ?? "Research";

/** A frontmatter value on one line, quoted when YAML would misread it. */
function yamlValue(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  return /^[\w(][^:#]*$/.test(one) && !/^(yes|no|true|false|null)$/i.test(one) ? one : JSON.stringify(one);
}

/** The whole `brief.md` for a new topic. */
export function briefText(title: string, brief: Brief, context: string): string {
  const known = context.trim();
  return `---
question: ${yamlValue(brief.question)}
kind: ${brief.kind}
created: ${brief.created}
---

# ${title}

## Question

${brief.question.trim()}

## Why it matters

## Perspectives

## Key concepts and search terms

## Inclusion criteria

## Exclusion criteria

## Time window and sources

## What the student already knows

${known}
`.replace(/\n{3,}$/, "\n");
}

/** The frontmatter's fields; missing ones read empty, an unknown kind as a
 *  literature review. */
export function parseBrief(text: string): Brief {
  const m = /^---\n([\s\S]*?)\n---/.exec(text.replace(/\r\n?/g, "\n"));
  const fields: Record<string, string> = {};
  for (const line of (m?.[1] ?? "").split("\n")) {
    const kv = /^(\w+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let value = kv[2].trim();
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value) as string;
      } catch {
        value = value.slice(1, -1);
      }
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1).replace(/''/g, "'");
    }
    fields[kv[1]] = value;
  }
  const kind = TOPIC_KINDS.some((k) => k.value === fields.kind) ? (fields.kind as TopicKind) : "literature-review";
  return { question: fields.question ?? "", kind, created: fields.created ?? "" };
}

/** Today as `YYYY-MM-DD` in local time. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
