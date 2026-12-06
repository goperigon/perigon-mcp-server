import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import type { SocialLinkedInPost } from "../../../types/social";
import { ToolCallback, ToolDefinition } from "../types";
import { noResults, toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import {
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

const LINKEDIN_KEYWORD_MAX_OPERATORS = 5;
const QUOTED_PHRASE = /"(?:[^"\\]|\\.)*"/g;
const LINKEDIN_OPERATOR = /\b(?:AND|OR|NOT)\b/g;

/** Counts uppercase AND, OR, and NOT tokens outside double quotes. */
export function countLinkedInOperators(query: string): number {
  const withoutQuotes = query.replace(QUOTED_PHRASE, " ");
  return withoutQuotes.match(LINKEDIN_OPERATOR)?.length ?? 0;
}

export const linkedInPostsArgs = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .refine(
      (q) => countLinkedInOperators(q) <= LINKEDIN_KEYWORD_MAX_OPERATORS,
      `LinkedIn query must have at most ${LINKEDIN_KEYWORD_MAX_OPERATORS} AND/OR/NOT operators; split broad multi-region queries into smaller calls.`,
    )
    .describe(
      'LinkedIn keyword search, not X operators. Uppercase AND, OR, NOT — at most 5 operators total (more triggers upstream 500s; split broad queries instead). Quotes for exact phrases; parentheses group clauses; a space is not AND. Example: ("OpenAI" OR "ChatGPT") AND layoffs.',
    ),
  sortBy: z
    .enum(["DATE_POSTED", "RELEVANCE"])
    .optional()
    .describe("DATE_POSTED: newest first. RELEVANCE: best match."),
  datePosted: z
    .enum(["PAST_24H", "PAST_WEEK", "PAST_MONTH"])
    .optional()
    .describe("Only posts published within this window."),
  contentType: z
    .enum(["PHOTOS", "VIDEOS", "JOBS", "LIVE_VIDEOS", "DOCUMENTS"])
    .optional()
    .describe("Only posts with this content type. Omit for all posts."),
  authorTitle: z
    .string()
    .trim()
    .optional()
    .describe(
      'Only posts by authors whose job title matches, e.g. "CEO". Only set when the user asks.',
    ),
  page: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      "Page number, starting at 1. Use the next page from a previous call's output with identical other arguments.",
    ),
});

function formatLinkedInPost(post: SocialLinkedInPost): string {
  const author = post.author;
  const avatarLine = optionalMediaLine(
    "Author Avatar URL",
    author?.profilePictureUrl,
  );
  return [
    `<linkedin_post urn="${post.urn}"${post.url ? ` url="${post.url}"` : ""}${post.postedAt ? ` posted_at="${post.postedAt}"` : ""}>`,
    ...(author
      ? [
          `Author: ${author.fullName ?? author.username ?? "N/A"}${author.type ? ` (${author.type})` : ""}${author.url ? ` ${author.url}` : ""}`,
        ]
      : []),
    ...(avatarLine ? [avatarLine] : []),
    `Text: ${truncateText(post.text)}`,
    `Engagement: ${formatMetrics([
      ["reactions", post.reactions],
      ["likes", post.likes],
      ["comments", post.comments],
    ])}`,
    ...(post.reposted ? ["Repost: true"] : []),
    `</linkedin_post>`,
  ].join("\n");
}

function linkedInPostToViewItem(post: SocialLinkedInPost): ResultsViewItem {
  const avatarUrl = sanitizeImageUrl(post.author?.profilePictureUrl);
  return {
    id: post.urn,
    title: post.author?.fullName ?? post.author?.username ?? "LinkedIn post",
    subtitle: post.author?.type ?? undefined,
    description: post.text?.trim() || undefined,
    url: post.url ?? post.author?.url ?? undefined,
    imageUrl: avatarUrl,
    avatarUrl,
    imageShape: "avatar",
    date: post.postedAt ?? undefined,
    badge: "LinkedIn",
    metrics: [
      ...(post.reactions != null
        ? [{ label: "reactions", value: formatCompactNumber(post.reactions) }]
        : []),
      ...(post.comments != null
        ? [{ label: "comments", value: formatCompactNumber(post.comments) }]
        : []),
    ],
  };
}

export function searchLinkedInPosts(
  perigon: Perigon,
): ToolCallback<typeof linkedInPostsArgs> {
  return async ({
    query,
    ...rest
  }: z.infer<typeof linkedInPostsArgs>): Promise<CallToolResult> => {
    try {
      const result = await perigon.searchLinkedInPosts({
        q: query,
        ...rest,
        authorTitle: rest.authorTitle || undefined,
      });
      if (result.results.length === 0 && !result.nextPage) return noResults;
      return toolResult(
        [
          resultHeader(result, "LinkedIn posts"),
          ...result.results.map(formatLinkedInPost),
          result.nextPage
            ? `More results: call again with page=${result.nextPage} and identical other arguments.`
            : "No more results.",
        ].join("\n\n"),
        resultsViewContent({
          kind: "social",
          title: "LinkedIn Posts",
          items: result.results.map(linkedInPostToViewItem),
        }),
      );
    } catch (error) {
      console.error("Error searching LinkedIn posts:", error);
      return toolResult(
        `Error: Failed to search LinkedIn posts: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const linkedInPostsTool = {
  name: "search_linkedin_posts",
  title: "Search LinkedIn posts",
  description: `Search public LinkedIn posts by keyword, with author and reaction counts. Use for professional and B2B discussion, executive commentary, and hiring/industry chatter. Can take tens of seconds. ${SOCIAL_QUOTA_NOTE}`,
  parameters: linkedInPostsArgs,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => searchLinkedInPosts(perigon),
} satisfies ToolDefinition<typeof linkedInPostsArgs>;
