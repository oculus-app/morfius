import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CircleNotch, FilmSlate, Warning } from "@phosphor-icons/react";

import { FactLine, LengthBadge, SubjectFact } from "@/components/studio/videos/VideoFacts";
import { MediaTile } from "@/components/ui/layout/MediaGrid";
import { useStill } from "@/hooks/studio/useStill";
import { fmtAgo } from "@/lib/format/format";
import { videoHref } from "@/lib/studio/routes";
import { studioThumbnail, type VideoRow } from "@/lib/studio/videos";
import { useRenderStore } from "@/stores/studio/renderStore";

/** What a card says of a video.json that does not load; the video page has
 *  the technical line. The whole card opens it, so "Open video" is not a
 *  button of its own. */
function VideoProblem({ scene }: { scene: number | null }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 whitespace-normal">
      <span className="flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 font-medium text-warning">
        <Warning size={11} aria-hidden />
        Can't render
      </span>
      <span className="text-foreground">{scene != null ? `Scene ${scene}` : "This video"} has a problem</span>
      <span className="text-brand underline underline-offset-2">Open video</span>
    </span>
  );
}

/** A video in the grid, opening its detail: its thumbnail (a still from
 *  scene 0) with its length, title and facts; while it renders, a badge and a
 *  bar with the percentage. A series part reads "Part N" where the subject would. */
export function VideoCard({ video, part }: { video: VideoRow; part?: number }) {
  const navigate = useNavigate();
  const active = useRenderStore((s) => s.active[video.dir]);
  const still = useStill(`thumb:${video.slug}:${video.modified}`, () => studioThumbnail(video.slug));
  // A portrait video's still would be cropped to the frame; show it whole.
  const [portrait, setPortrait] = useState(false);
  const href = videoHref(video.slug, video.title);
  const pct = active?.fraction != null ? Math.round(active.fraction * 100) : null;

  return (
    <MediaTile
      href={href}
      onOpen={() => navigate(href)}
      title={video.title}
      progress={active ? (active.fraction ?? 0) : null}
      corner={<LengthBadge seconds={video.seconds} />}
      badge={
        active && (
          <span className="flex items-center gap-1 rounded-full bg-card/95 px-2 py-0.5 text-[11px] font-medium text-foreground shadow-sm">
            <CircleNotch size={11} className="animate-spin text-brand" />
            Rendering{pct != null && <span className="tabular-nums"> {pct}%</span>}
          </span>
        )
      }
      meta={
        video.problem ? (
          <VideoProblem scene={video.problemScene} />
        ) : (
          <FactLine
            facts={[
              part != null ? `Part ${part}` : video.subject && <SubjectFact course={video.subject} />,
              video.scenes != null && `${video.scenes} ${video.scenes === 1 ? "scene" : "scenes"}`,
              video.modified != null && fmtAgo(video.modified * 1000),
            ]}
          />
        )
      }
      picture={
        still.url ? (
          <img
            src={still.url}
            alt=""
            draggable={false}
            onLoad={(e) => setPortrait(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth)}
            className={portrait ? "size-full bg-black object-contain" : "size-full object-cover"}
          />
        ) : (
          <span className="flex size-full items-center justify-center text-muted-foreground" title={still.error ?? undefined}>
            <FilmSlate size={22} weight="light" />
          </span>
        )
      }
    />
  );
}
