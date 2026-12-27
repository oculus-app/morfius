/**
 * What choosing a parser means, worded once for onboarding's Library step and
 * Settings → Parsing (docs/parsing.md). The statements are checked against the
 * cloud client (`parse/mineru/client/`): it uploads each PDF, and each Office
 * document as its converted PDF, under its file name.
 */
export const CLOUD_PARSER_WARNING =
  "MinerU cloud is hosted in the PRC (mineru.net, cdn-mineru.openxlab.org.cn). Every PDF, and every Office document as a PDF, is uploaded there with its file name. MinerU gives no guarantee that uploads or results are deleted, and publishes no data-processing or retention terms for it.";

/** Each warning in one line, shown with the whole of it folded beneath. */
export const CLOUD_PARSER_LINE = "Your PDFs and Office files are uploaded to MinerU's service in the PRC.";
export const LOCAL_PARSER_LINE = "Your PDFs stay on this computer.";

export const LOCAL_PARSER_NOTE =
  "A local MinerU server is one you install and start yourself: PDFs stay on this computer.";
