import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import type { SocialPodcastEpisode } from "../../../types/social";
import { ToolCallback, ToolDefinition } from "../types";
import { noResults, toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import {
  pageFooter,
  resultHeader,
  SOCIAL_QUOTA_NOTE,
  truncateText,
} from "./formatting";
import { RESULTS_TOOL_META } from "../../apps/results-viewer-html";
import {
  optionalMediaLine,
  resultsViewContent,
  sanitizeImageUrl,
  type ResultsViewItem,
} from "../utils/results-view";

export const podcastEpisodesArgs = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .describe(
      'Query over transcripts, titles, and descriptions (max 50 terms). Supports AND, OR, NOT, quoted phrases, proximity ("solar energy"~5), and trailing wildcards (energ*).',
    ),
  from: z
    .string()
    .optional()
    .describe("Only episodes published at or after this ISO 8601 timestamp."),
  to: z
    .string()
    .optional()
    .describe("Only episodes published before this ISO 8601 timestamp."),
  language: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "language must be a two-letter ISO 639-1 code")
    .optional()
    .describe("Two-letter ISO 639-1 language code (e.g. en, es, de)."),
  searchFields: z
    .array(z.enum(["TRANSCRIPTION", "TITLE", "DESCRIPTION"]))
    .optional()
    .describe(
      "Fields to search (`TRANSCRIPTION`, `TITLE`, `DESCRIPTION`). Omit to search all fields.",
    ),
  podcastIds: z
    .array(z.string().trim().min(1))
    .max(50)
    .optional()
    .describe("Filter to up to 50 specific podcast IDs."),
  categoryIds: z
    .array(z.string().trim().min(1))
    .max(50)
    .optional()
    .describe("Filter to up to 50 podcast category IDs."),
  minDurationSec: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Minimum episode duration in seconds (e.g. 600 to skip trailers)."),
  hasGuests: z
    .boolean()
    .optional()
    .describe("Filter for episodes with (true) or without (false) guests."),
  hasSponsors: z
    .boolean()
    .optional()
    .describe("Filter for sponsored (true) or unsponsored (false) episodes."),
  sort: z
    .enum(["POSTED_AT", "RELEVANCE"])
    .optional()
    .describe("POSTED_AT (default, newest first) or RELEVANCE."),
  page: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("1-based page number. Pass nextPage from a previous call's output with identical filters."),
});

function formatPodcastEpisode(ep: SocialPodcastEpisode): string {
  const attrs = [
    `id="${ep.id}"`,
    ep.url ? `url="${ep.url}"` : null,
    ep.postedAt ? `posted_at="${ep.postedAt}"` : null,
    ep.durationSec != null ? `duration_sec="${ep.durationSec}"` : null,
  ].filter(Boolean);
  const links = [
    ep.appleUrl ? `apple=${ep.appleUrl}` : null,
    ep.spotifyUrl ? `spotify=${ep.spotifyUrl}` : null,
    ep.youtubeUrl ? `youtube=${ep.youtubeUrl}` : null,
  ].filter(Boolean);
  const lines = [`<podcast_episode ${attrs.join(" ")}>`];
  lines.push(`Title: ${ep.title ?? "N/A"}`);
  if (ep.podcast) {
    lines.push(
      `Podcast: ${ep.podcast.name ?? ep.podcast.id} (id=${ep.podcast.id})${ep.podcast.url ? ` ${ep.podcast.url}` : ""}`,
    );
  }
  if (ep.hosts && ep.hosts.length > 0) {
    lines.push(`Hosts: ${ep.hosts.join(", ")}`);
  }
  if (ep.guests && ep.guests.length > 0) {
    lines.push(`Guests: ${ep.guests.join(", ")}`);
  }
  if (ep.summary?.trim()) {
    lines.push(`Summary: ${truncateText(ep.summary)}`);
  }
  if (ep.highlights && ep.highlights.length > 0) {
    const snippets = ep.highlights
      .slice(0, 5)
      .map((h) => `[${h.field}] ${truncateText(h.text)}`);
    lines.push(`Highlights:\n${snippets.join("\n")}`);
  }
  const imageLine = optionalMediaLine("Image URL", ep.imageUrl);
  if (imageLine) {
    lines.push(imageLine);
  }
  if (links.length > 0) {
    lines.push(`Links: ${links.join(", ")}`);
  }
  lines.push(`</podcast_episode>`);
  return lines.join("\n");
}

function podcastEpisodeToViewItem(ep: SocialPodcastEpisode): ResultsViewItem {
  const durationMin =
    ep.durationSec != null ? `${Math.max(1, Math.round(ep.durationSec / 60))}m` : null;
  return {
    id: ep.id,
    title: ep.title ?? "Untitled episode",
    subtitle:
      [ep.podcast?.name, ep.hosts?.length ? ep.hosts.join(", ") : null]
        .filter(Boolean)
        .join(" · ") || undefined,
    description: ep.summary?.trim() || ep.highlights?.[0]?.text || undefined,
    url: ep.url ?? ep.spotifyUrl ?? ep.appleUrl ?? ep.youtubeUrl ?? undefined,
    imageUrl: sanitizeImageUrl(ep.imageUrl),
    imageShape: "logo",
    date: ep.postedAt ?? undefined,
    badge: "Podcast",
    metrics: durationMin ? [{ label: "duration", value: durationMin }] : undefined,
  };
}

export function searchPodcastEpisodes(
  perigon: Perigon,
): ToolCallback<typeof podcastEpisodesArgs> {
  return async ({
    query,
    ...rest
  }: z.infer<typeof podcastEpisodesArgs>): Promise<CallToolResult> => {
    try {
      const result = await perigon.searchPodcastEpisodes({
        q: query,
        ...rest,
      });
      if (result.results.length === 0 && result.nextPage == null) {
        return noResults;
      }
      return toolResult(
        [
          resultHeader(result, "podcast episodes"),
          ...result.results.map(formatPodcastEpisode),
          pageFooter(result),
        ].join("\n\n"),
        resultsViewContent({
          kind: "social",
          title: "Podcast Episodes",
          items: result.results.map(podcastEpisodeToViewItem),
        }),
      );
    } catch (error) {
      console.error("Error searching podcast episodes:", error);
      return toolResult(
        `Error: Failed to search podcast episodes: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const podcastEpisodesTool = {
  name: "search_podcast_episodes",
  title: "Search podcast episodes",
  description: `Search podcast episodes by transcripts, titles, and descriptions, newest first. Best for exec/founder/investor interviews, candid B2B/practitioner product comparisons, earned-media audio, and early industry narratives. Returns summaries and highlights, not full transcripts. ${SOCIAL_QUOTA_NOTE}`,
  parameters: podcastEpisodesArgs,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => searchPodcastEpisodes(perigon),
} satisfies ToolDefinition<typeof podcastEpisodesArgs>;
