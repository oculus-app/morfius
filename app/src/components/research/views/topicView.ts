/** The topic page's four views, chosen by `?view=` so a link or a restored
 *  tab lands on the same one; the Overview is the bare path. */
export const TOPIC_VIEWS = ["overview", "literature", "writing", "project"] as const;
export type TopicView = (typeof TOPIC_VIEWS)[number];

export const asTopicView = (raw: string | null): TopicView =>
  (TOPIC_VIEWS as readonly string[]).includes(raw ?? "") ? (raw as TopicView) : "overview";
