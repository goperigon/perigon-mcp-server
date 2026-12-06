/**
 * Shared typed `structuredContent.view` contract for Perigon MCP entity lists,
 * news/social results, and leaderboards.
 *
 * - Programmatic / API-style MCP clients consume `structuredContent.view` directly
 *   with canonical media fields (`imageUrl`, `avatarUrl`, `mediaUrls`).
 * - MCP Apps-capable hosts (`SEP-1865`) render `ui://perigon/results-viewer`
 *   using this payload automatically.
 */

export type ResultsViewKind =
  | "articles"
  | "stories"
  | "journalists"
  | "sources"
  | "people"
  | "companies"
  | "leaderboard"
  | "social";

export type ResultsImageShape = "landscape" | "avatar" | "logo";

export interface ResultsViewMetric {
  label: string;
  value: string;
}

export interface ResultsViewItem {
  id?: string;
  rank?: number;
  title: string;
  subtitle?: string;
  description?: string;
  url?: string;
  /** Primary visual: article/story image, video/post thumbnail, person/journalist photo, or source/company logo. */
  imageUrl?: string;
  /** Optional creator/author avatar (used on social posts that also have post media/thumbnails). */
  avatarUrl?: string;
  /** Additional post media image URLs (e.g., X post photos). */
  mediaUrls?: string[];
  imageShape?: ResultsImageShape;
  date?: string;
  badge?: string;
  metrics?: ResultsViewMetric[];
  tags?: string[];
}

export interface ResultsViewPayload {
  kind: ResultsViewKind;
  title: string;
  total?: number;
  page?: number;
  size?: number;
  items: ResultsViewItem[];
}

/** Returns a trimmed http(s) URL or `undefined` (drops empty strings and non-URL placeholders like Reddit's "self"/"default"). */
export function sanitizeImageUrl(
  url: string | null | undefined,
): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  return trimmed;
}

/** Returns an optional text line when `url` is a valid http(s) URL, else `null` (avoids noisy `Image URL: N/A` lines). */
export function optionalMediaLine(
  label: string,
  url: string | null | undefined,
): string | null {
  const clean = sanitizeImageUrl(url);
  return clean ? `${label}: ${clean}` : null;
}

export function formatCompactNumber(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

/** Returns a Google favicon URL for a domain, or `undefined` if the domain is empty/invalid. */
export function googleFaviconUrl(
  domain: string | null | undefined,
  size = 64,
): string | undefined {
  if (!domain) return undefined;
  const clean = domain
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    ?.trim();
  if (!clean || !clean.includes(".")) return undefined;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=${size}`;
}

/** Wraps a `ResultsViewPayload` in the `structuredContent` envelope expected by `results-viewer.html`. */
export function resultsViewContent(
  view: ResultsViewPayload,
): Record<string, unknown> {
  return { view };
}
