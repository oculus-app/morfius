/** A download's whole percent, or null while its size is unknown. */
export function downloadPercent(downloaded: number, total: number | null): number | null {
  if (!total || total <= 0) return null;
  return Math.min(100, Math.floor((downloaded / total) * 100));
}

/** `latest.json`'s `pub_date` as "12 Mar 2026"; null when it is absent or unreadable. */
export function releaseDate(published: string | null, locale?: string): string | null {
  if (!published) return null;
  const date = new Date(published);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}
