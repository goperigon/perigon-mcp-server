import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import { ToolCallback, ToolDefinition } from "../types";
import { noResults, toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import {
  formatKeywordPost,
  keywordPostToViewItem,
  offsetFooter,
  resultHeader,
  SOCIAL_QUOTA_NOTE,
} from "./formatting";
import { RESULTS_TOOL_META } from "../../apps/results-viewer-html";
import { resultsViewContent } from "../utils/results-view";

export const instagramPostsArgs = z.object({
  keywords: z
    .array(z.string().trim().min(1).max(100))
    .max(20)
    .optional()
    .describe(
      "Up to 20 keywords (max 100 chars each); posts matching any entry are returned (OR across entries). Matches captions, transcripts, on-screen text, and hashtags. Optional when handles is provided. No X operators.",
    ),
  matchMode: z
    .enum(["ALL_WORDS", "EXACT_PHRASE"])
    .default("ALL_WORDS")
    .describe(
      "ALL_WORDS (default): all words in a keyword entry must appear in any order. EXACT_PHRASE: words must appear together in order.",
    ),
  handles: z
    .array(z.string().trim().min(1))
    .max(250)
    .optional()
    .describe(
      "Instagram account handles to include (with or without leading @). Can be used alone to fetch an account's posts, or combined with keywords.",
    ),
  excludeHandles: z
    .array(z.string().trim().min(1))
    .max(250)
    .optional()
    .describe("Instagram account handles to exclude (with or without leading @)."),
  language: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "language must be a two-letter ISO 639-1 code")
    .optional()
    .describe("Two-letter ISO 639-1 language code (e.g. en, ko, ja)."),
  country: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "country must be a two-letter ISO 3166-1 code")
    .optional()
    .describe("Two-letter ISO 3166-1 country code (e.g. US, KR, JP)."),
  searchFields: z
    .array(z.enum(["CAPTION", "TRANSCRIPT", "ON_SCREEN_TEXT", "HASHTAGS"]))
    .optional()
    .describe(
      "Fields to search (`CAPTION`, `TRANSCRIPT`, `ON_SCREEN_TEXT`, `HASHTAGS`). Omit to search all fields.",
    ),
  excludeKeywords: z
    .array(z.string().trim().min(1).max(100))
    .max(20)
    .optional()
    .describe("Keywords or phrases to exclude across the enabled search fields."),
  excludeLinkOnlyMatches: z
    .boolean()
    .optional()
    .describe("Drop posts where keywords only appear inside caption URLs."),
  sort: z
    .enum(["PUBLISHED_AT", "VIEWS", "LIKES", "FOLLOWERS"])
    .optional()
    .describe("PUBLISHED_AT (default), VIEWS, LIKES, or FOLLOWERS."),
  from: z
    .string()
    .optional()
    .describe("Only posts published at or after this ISO 8601 date or timestamp."),
  to: z
    .string()
    .optional()
    .describe("Only posts published at or before this ISO 8601 date or timestamp."),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Pass nextOffset from a previous call's output with identical filters."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("Posts per page (1-100, default 20)."),
});

export function searchInstagramPosts(
  perigon: Perigon,
): ToolCallback<typeof instagramPostsArgs> {
  return async (
    args: z.infer<typeof instagramPostsArgs>,
  ): Promise<CallToolResult> => {
    if (!args.keywords?.length && !args.handles?.length) {
      return toolResult(
        "Error: Provide at least one keyword or handle to search Instagram posts.",
      );
    }
    try {
      const result = await perigon.searchInstagramPosts(args);
      if (result.results.length === 0 && result.nextOffset == null) {
        return noResults;
      }
      return toolResult(
        [
          resultHeader(result, "Instagram posts"),
          ...result.results.map((post) =>
            formatKeywordPost(post, "instagram_post"),
          ),
          offsetFooter(result),
        ].join("\n\n"),
        resultsViewContent({
          kind: "social",
          title: "Instagram Posts",
          items: result.results.map((post) =>
            keywordPostToViewItem(post, "Instagram"),
          ),
        }),
      );
    } catch (error) {
      console.error("Error searching Instagram posts:", error);
      return toolResult(
        `Error: Failed to search Instagram posts: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const instagramPostsTool = {
  name: "search_instagram_posts",
  title: "Search Instagram posts",
  description: `Search public Instagram posts and reels by keyword and/or account handle, newest first. Supports handles, excludeHandles, language, country, searchFields, and excludeKeywords. Matches captions, spoken transcripts, on-screen text, and hashtags. ${SOCIAL_QUOTA_NOTE}`,
  parameters: instagramPostsArgs,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => searchInstagramPosts(perigon),
} satisfies ToolDefinition<typeof instagramPostsArgs>;
