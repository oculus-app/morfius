import {
  Books,
  Cards,
  DownloadSimple,
  FigmaLogo,
  FilmSlate,
  Flask,
  FolderUser,
  GearSix,
  GithubLogo,
  Globe,
  GraduationCap,
  HardDrives,
  Lightbulb,
  Lightning,
  ListChecks,
  NotionLogo,
  OpenAiLogo,
  PuzzlePiece,
  SlackLogo,
  SlidersHorizontal,
  StripeLogo,
  TerminalWindow,
  Triangle,
  UserCircle,
  Video,
  type Icon,
} from "@phosphor-icons/react";

import { MorfiusIcon } from "@/components/icons/MorfiusIcon";
import type { ExtraServer, ExtraServerGroup, SkillSectionId } from "@/lib/harness/extras";

/** Each group's glyph, on its band; Morfius's own group wears the app's owl. */
export const SKILL_GROUP_ICON: Record<SkillSectionId, Icon> = {
  morfius: MorfiusIcon,
  installed: DownloadSimple,
  personal: FolderUser,
};

export const SERVER_GROUP_ICON: Record<ExtraServerGroup, Icon> = {
  own: HardDrives,
  plugin: PuzzlePiece,
  account: UserCircle,
};

/** Where a server is set up, beside the words in its row. */
export const SET_UP_ICON: Record<ExtraServerGroup, Icon> = {
  own: GearSix,
  plugin: PuzzlePiece,
  account: UserCircle,
};

/** How a server runs, as the glyph leading its row. */
export const TRANSPORT_ICON: Record<ExtraServer["transport"], Icon> = {
  command: TerminalWindow,
  remote: Globe,
};

export const TRANSPORT_LABEL: Record<ExtraServer["transport"], string> = {
  command: "Local command",
  remote: "Remote",
};

/** Morfius's own skills take the glyph of the part of the app they serve. */
const BUILT_IN: Record<string, Icon> = {
  "morfius-lectures": Video,
  "morfius-library": Books,
  "morfius-plan": ListChecks,
  "morfius-research": Flask,
  "morfius-revision": Lightbulb,
  "morfius-studio": FilmSlate,
  "morfius-tutor": GraduationCap,
  "morfius-ui": Cards,
  "morfius-widgets": SlidersHorizontal,
};

/** A vendor's own mark, for a name that carries the vendor's. */
const VENDORS: Record<string, Icon> = {
  stripe: StripeLogo,
  vercel: Triangle,
  github: GithubLogo,
  figma: FigmaLogo,
  notion: NotionLogo,
  slack: SlackLogo,
  openai: OpenAiLogo,
};

/**
 * A glyph for a skill or a plugin from its name: a built-in's own, else the
 * mark of the vendor one of the name's whole words names, else `fallback`.
 * Nothing is guessed from what a name is about, so most rows share the
 * fallback.
 */
export function glyphFor(name: string, fallback: Icon): Icon {
  const lower = name.toLowerCase();
  const own = BUILT_IN[lower];
  if (own) return own;
  const vendor = lower.split(/[^a-z0-9]+/).find((word) => word in VENDORS);
  return vendor ? VENDORS[vendor] : fallback;
}

export function skillGlyph(name: string): Icon {
  return glyphFor(name, Lightning);
}

export function pluginGlyph(name: string): Icon {
  return glyphFor(name, PuzzlePiece);
}
