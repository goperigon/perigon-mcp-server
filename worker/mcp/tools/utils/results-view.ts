import { z } from "zod";

/**
 * Shared typed `structuredContent.view` contract for Perigon MCP entity lists,
 * news/social results, and leaderboards.
 *
 * - Programmatic / API-style MCP clients consume `structuredContent.view` directly
 *   with canonical media fields (`imageUrl`, `avatarUrl`, `mediaUrls`).
 * - MCP Apps-capable hosts (`SEP-1865`) render `ui://perigon/results-viewer/v2.html`
 *   using this payload automatically.
 */

const imageShape = z.enum(["landscape", "avatar", "logo"]);
const metric = z.object({ label: z.string(), value: z.string() });
const item = z.object({
  id: z.string().optional(),
  rank: z.number().optional(),
  title: z.string(),
  subtitle: z.string().optional(),
  description: z.string().optional(),
  url: z.string().optional(),
  imageUrl: z.string().optional(),
  avatarUrl: z.string().optional(),
  mediaUrls: z.array(z.string()).optional(),
  imageShape: imageShape.optional(),
  date: z.string().optional(),
  badge: z.string().optional(),
  metrics: z.array(metric).optional(),
  tags: z.array(z.string()).optional(),
});
const payload = z.object({
  kind: z.enum([
    "articles", "stories", "journalists", "sources",
    "people", "companies", "leaderboard", "social",
  ]),
  title: z.string(),
  total: z.number().optional(),
  page: z.number().optional(),
  size: z.number().optional(),
  items: z.array(item),
});

export type ResultsViewPayload = z.infer<typeof payload>;
export type ResultsViewKind = ResultsViewPayload["kind"];
export type ResultsImageShape = z.infer<typeof imageShape>;
export type ResultsViewMetric = z.infer<typeof metric>;
export type ResultsViewItem = z.infer<typeof item>;
export const resultsOutput = z.object({ view: payload.optional() });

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
