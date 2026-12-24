/**
 * Where a clicked link would take the app's own window, worked out as WebKit
 * works it out: the attribute is resolved against the page's address by the
 * URL parser, which strips leading and trailing whitespace and tabs and
 * newlines anywhere, reads `\` as `/` in a web address, and lets `https:host`
 * name a host. A prefix test on the raw text misses all of those, and a link
 * the net misses navigates the whole window (`docs/shell.md`).
 *
 * Returns the absolute http(s) address of a link that leaves the app, or null
 * for any other (a route, a hash, `mailto:`: `systemTarget`).
 */
export function externalTarget(
  href: string | null | undefined,
  base: string,
): string | null {
  if (!href) return null;
  let url: URL;
  let page: URL;
  try {
    url = new URL(href, base);
    page = new URL(base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (page.protocol === url.protocol && page.host === url.host) return null;
  return url.href;
}

/**
 * The address of a link another app handles, a `mailto:` or a `tel:`, or null.
 * The window's native guard refuses both, so the click net hands them to the
 * system.
 */
export function systemTarget(href: string | null | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    return url.protocol === "mailto:" || url.protocol === "tel:" ? url.href : null;
  } catch {
    return null;
  }
}
