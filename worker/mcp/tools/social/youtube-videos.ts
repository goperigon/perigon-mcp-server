import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import type { SocialYoutubeVideo } from "../../../types/social";
import { ToolCallback, ToolDefinition } from "../types";
import { noResults, toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import {
  cursorFooter,
  formatMetrics,
  resultHeader,
  SOCIAL_QUOTA_NOTE,
  truncateText,
} from "./formatting";
import { RESULTS_TOOL_META } from "../../apps/results-viewer-html";
import {
  formatCompactNumber,
  optionalMediaLine,
  resultsViewContent,
  sanitizeImageUrl,
  type ResultsViewItem,
} from "../utils/results-view";

export const youtubeVideosArgs = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .describe(
      'YouTube search syntax: terms, quoted phrases, OR, -term exclusions, and intitle:. Does not support AND or parentheses grouping.',
    ),
  uploadDate: z
    .enum(["TODAY", "THIS_WEEK", "THIS_MONTH", "THIS_YEAR"])
    .optional()
    .describe("Only videos uploaded within this relative window. Omit for any time."),
  from: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Only return videos published at or after this ISO 8601 date or timestamp (e.g. 2026-11-14). Applies to VIDEOS; SHORTS lack exact publish dates.",
    ),
  to: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Only return videos published at or before this ISO 8601 date or timestamp (e.g. 2026-11-17). Applies to VIDEOS; SHORTS lack exact publish dates.",
    ),
  sort: z
    .enum(["RELEVANCE", "POPULAR"])
    .optional()
    .describe("RELEVANCE (default) or POPULAR. YouTube search cannot sort by upload date."),
  type: z
    .enum(["VIDEOS", "SHORTS"])
    .optional()
    .describe(
      "VIDEOS (default): exact publish dates and short description excerpts. SHORTS: only id, title, URL, and view count.",
    ),
  region: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "Two-letter ISO 3166-1 code")
    .optional()
    .describe("Two-letter ISO 3166-1 country code (e.g. US, KR, JP)."),
  duration: z
    .enum(["UNDER_3_MIN", "BETWEEN_3_AND_20_MIN", "OVER_20_MIN"])
    .optional()
    .describe("Video length filter (VIDEOS only; ignored for SHORTS)."),
  cursor: z
    .string()
    .optional()
    .describe("Pass nextCursor from a previous call's output with identical filters."),
});

function formatYoutubeVideo(video: SocialYoutubeVideo): string {
  const attrs = [
    `id="${video.id}"`,
    `url="${video.url}"`,
    `type="${video.isShort ? "short" : "video"}"`,
    video.publishedAt ? `published_at="${video.publishedAt}"` : null,
    !video.publishedAt && video.publishedTimeText
      ? `published="${video.publishedTimeText}"`
      : null,
    video.durationSec != null ? `duration_sec="${video.durationSec}"` : null,
  ].filter(Boolean);
  const lines = [`<youtube_video ${attrs.join(" ")}>`];
  lines.push(`Title: ${video.title ?? "N/A"}`);
  if (video.channel) {
    const handle = video.channel.handle ? `@${video.channel.handle}` : null;
    lines.push(
      `Channel: ${video.channel.name ?? handle ?? video.channel.id}${handle && video.channel.name ? ` (${handle})` : ""}${video.channel.url ? ` ${video.channel.url}` : ""}`,
    );
  }
  if (video.description?.trim()) {
    lines.push(`Description: ${truncateText(video.description, 300)}`);
  }
  const thumbnailLine = optionalMediaLine("Thumbnail URL", video.thumbnailUrl);
  if (thumbnailLine) {
    lines.push(thumbnailLine);
  }
  lines.push(
    `Engagement: ${formatMetrics([
      ["views", video.viewCount],
      ["likes", video.likeCount],
    ])}`,
  );
  lines.push(`</youtube_video>`);
  return lines.join("\n");
}

function youtubeVideoToViewItem(video: SocialYoutubeVideo): ResultsViewItem {
  const channelLabel =
    video.channel?.name ??
    (video.channel?.handle ? `@${video.channel.handle}` : undefined);
  return {
    id: video.id,
    title: video.title ?? "Untitled video",
    subtitle: channelLabel,
    description: video.description?.trim() || undefined,
    url: video.url,
    imageUrl: sanitizeImageUrl(video.thumbnailUrl),
    imageShape: "landscape",
    date: video.publishedAt ?? undefined,
    badge: video.isShort ? "YouTube Short" : "YouTube",
    metrics: [
      ...(video.viewCount != null
        ? [{ label: "views", value: formatCompactNumber(video.viewCount) }]
        : []),
      ...(video.likeCount != null
        ? [{ label: "likes", value: formatCompactNumber(video.likeCount) }]
        : []),
    ],
  };
}

export function searchYoutubeVideos(
  perigon: Perigon,
): ToolCallback<typeof youtubeVideosArgs> {
  return async ({
    query,
    ...rest
  }: z.infer<typeof youtubeVideosArgs>): Promise<CallToolResult> => {
    try {
      const result = await perigon.searchYoutubeVideos({
        q: query,
        ...rest,
      });
      if (result.results.length === 0 && !result.nextCursor) return noResults;
      return toolResult(
        [
          resultHeader(result, "YouTube videos"),
          ...result.results.map(formatYoutubeVideo),
          cursorFooter(result),
        ].join("\n\n"),
        resultsViewContent({
          kind: "social",
          title: "YouTube Videos",
          items: result.results.map(youtubeVideoToViewItem),
        }),
      );
    } catch (error) {
      console.error("Error searching YouTube videos:", error);
      return toolResult(
        `Error: Failed to search YouTube videos: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const youtubeVideosTool = {
  name: "search_youtube_videos",
  title: "Search YouTube videos",
  description: `Search YouTube videos or Shorts by keyword. Videos include exact publish dates and short description excerpts; Shorts return only id, title, URL, and view count. Transcripts are not included. ${SOCIAL_QUOTA_NOTE}`,
  parameters: youtubeVideosArgs,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => searchYoutubeVideos(perigon),
} satisfies ToolDefinition<typeof youtubeVideosArgs>;

export const youtubeChannelVideosArgs = z.object({
  handle: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("YouTube channel handle (with or without leading @). Provide handle or channelId."),
  channelId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("YouTube channel ID (e.g. UC...). Provide handle or channelId."),
  sort: z
    .enum(["LATEST", "POPULAR"])
    .optional()
    .describe("LATEST (default, newest uploads first) or POPULAR (most viewed)."),
  cursor: z
    .string()
    .optional()
    .describe("Pass nextCursor from a previous call's output with identical handle/channelId and sort."),
});

export function getYoutubeChannelVideos(
  perigon: Perigon,
): ToolCallback<typeof youtubeChannelVideosArgs> {
  return async (
    args: z.infer<typeof youtubeChannelVideosArgs>,
  ): Promise<CallToolResult> => {
    if (!args.handle && !args.channelId) {
      return toolResult(
        "Error: Provide either handle or channelId to fetch YouTube channel videos.",
      );
    }
    try {
      const result = await perigon.getYoutubeChannelVideos(args);
      if (result.results.length === 0 && !result.nextCursor) return noResults;
      return toolResult(
        [
          resultHeader(result, "YouTube channel videos"),
          ...result.results.map(formatYoutubeVideo),
          cursorFooter(result),
        ].join("\n\n"),
        resultsViewContent({
          kind: "social",
          title: "YouTube Channel Videos",
          items: result.results.map(youtubeVideoToViewItem),
        }),
      );
    } catch (error) {
      console.error("Error fetching YouTube channel videos:", error);
      return toolResult(
        `Error: Failed to fetch YouTube channel videos: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const youtubeChannelVideosTool = {
  name: "get_youtube_channel_videos",
  title: "Get YouTube channel videos",
  description: `Get videos uploaded by a specific YouTube channel by handle or channelId, sorted by LATEST (chronological) or POPULAR. Use this when monitoring or inspecting a specific creator or company YouTube channel. ${SOCIAL_QUOTA_NOTE}`,
  parameters: youtubeChannelVideosArgs,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => getYoutubeChannelVideos(perigon),
} satisfies ToolDefinition<typeof youtubeChannelVideosArgs>;
