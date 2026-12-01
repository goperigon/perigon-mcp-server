import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import { ToolCallback, ToolDefinition } from "../types";
import { noResults, toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import {
  formatKeywordPost,
  offsetFooter,
  resultHeader,
  SOCIAL_QUOTA_NOTE,
} from "./formatting";

export const tikTokPostsArgs = z.object({
  keywords: z
    .array(z.string().trim().min(1).max(100))
    .min(1)
    .max(20)
    .describe(
      "1-20 keywords (max 100 chars each); posts matching any entry are returned (OR across entries). Matches captions, transcripts, on-screen text, and hashtags. No X operators.",
    ),
  matchMode: z
    .enum(["ALL_WORDS", "EXACT_PHRASE"])
    .default("ALL_WORDS")
    .describe(
      "ALL_WORDS (default): all words in a keyword entry must appear in any order. EXACT_PHRASE: words must appear together in order.",
    ),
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

export function searchTikTokPosts(
  perigon: Perigon,
): ToolCallback<typeof tikTokPostsArgs> {
  return async (
    args: z.infer<typeof tikTokPostsArgs>,
  ): Promise<CallToolResult> => {
    try {
      const result = await perigon.searchTikTokPosts(args);
      if (result.results.length === 0 && result.nextOffset == null) {
        return noResults;
      }
      return toolResult(
        [
          resultHeader(result, "TikTok posts"),
          ...result.results.map((post) =>
            formatKeywordPost(post, "tiktok_post"),
          ),
          offsetFooter(result),
        ].join("\n\n"),
      );
    } catch (error) {
      console.error("Error searching TikTok posts:", error);
      return toolResult(
        `Error: Failed to search TikTok posts: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const tikTokPostsTool = {
  name: "search_tiktok_posts",
  title: "Search TikTok posts",
  description: `Search public TikTok videos and photo posts by keyword, newest first. Matches captions, spoken transcripts, on-screen text, and hashtags. ${SOCIAL_QUOTA_NOTE}`,
  parameters: tikTokPostsArgs,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  createHandler: (perigon: Perigon) => searchTikTokPosts(perigon),
} satisfies ToolDefinition<typeof tikTokPostsArgs>;
