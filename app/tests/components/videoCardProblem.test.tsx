import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { VideoCard } from "@/components/studio/videos/VideoCard";
import type { VideoRow } from "@/lib/studio/videos";

const video: VideoRow = {
  slug: "v", dir: "/x/v", title: "When supply shifts", subject: null, scenes: null, series: null, part: null,
  narrated: false, renders: [], modified: null, threadId: null, seconds: null,
  problem: "/x/v/video.json: missing field `component` at line 12", problemScene: 3,
};
const render = (row: VideoRow) =>
  renderToStaticMarkup(<MemoryRouter><VideoCard video={row} /></MemoryRouter>);

describe("a video that does not load", () => {
  test("names the scene and keeps the technical line off the card", () => {
    const html = render(video);
    expect(html).toContain("Scene 3 has a problem");
    expect(html).not.toContain("missing field");
  });

  test("says so of the video when no one scene is at fault", () => {
    expect(render({ ...video, problemScene: null })).toContain("This video has a problem");
  });
});
