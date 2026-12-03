/**
 * Social media tools (`/v1/social/*`). Kept out of `TOOL_DEFINITIONS` because
 * they are gated by the organization's social sources rather than API key
 * scopes. MCP sessions and the playground chat register only the tools the
 * organization can use; the playground tool list includes all of them with
 * their `socialSource` so the UI can lock unavailable ones.
 */
import { SocialSource } from "../../../types/types";
import type { ToolDefinition } from "../types";
import { instagramPostsTool } from "./instagram-posts";
import {
  linkedInCompanyPostsTool,
  linkedInPersonActivityTool,
} from "./linkedin-feeds";
import { linkedInPostsTool } from "./linkedin-posts";
import { podcastEpisodesTool } from "./podcast-episodes";
import { redditPostsTool } from "./reddit-posts";
import { tikTokPostsTool } from "./tiktok-posts";
import { xPostsTool } from "./x-posts";
import {
  youtubeChannelVideosTool,
  youtubeVideosTool,
} from "./youtube-videos";

export { instagramPostsTool } from "./instagram-posts";
export {
  linkedInCompanyPostsTool,
  linkedInPersonActivityTool,
} from "./linkedin-feeds";
export { linkedInPostsTool } from "./linkedin-posts";
export { podcastEpisodesTool } from "./podcast-episodes";
export { redditPostsTool } from "./reddit-posts";
export { tikTokPostsTool } from "./tiktok-posts";
export { xPostsTool } from "./x-posts";
export {
  youtubeChannelVideosTool,
  youtubeVideosTool,
} from "./youtube-videos";

const SOCIAL_TOOLS = {
  search_x_posts: xPostsTool,
  search_reddit_posts: redditPostsTool,
  search_linkedin_posts: linkedInPostsTool,
  get_linkedin_person_activity: linkedInPersonActivityTool,
  get_linkedin_company_posts: linkedInCompanyPostsTool,
  search_instagram_posts: instagramPostsTool,
  search_tiktok_posts: tikTokPostsTool,
  search_podcast_episodes: podcastEpisodesTool,
  search_youtube_videos: youtubeVideosTool,
  get_youtube_channel_videos: youtubeChannelVideosTool,
} as const;

export type SocialToolName = keyof typeof SOCIAL_TOOLS;

export const SOCIAL_TOOL_DEFINITIONS: Record<
  SocialToolName,
  ToolDefinition<any>
> = SOCIAL_TOOLS;

export const SOCIAL_TOOL_NAMES = Object.keys(
  SOCIAL_TOOL_DEFINITIONS,
) as SocialToolName[];

/** The social source an organization needs for each tool (checked upstream by `SocialController`). */
export const SOCIAL_TOOL_SOURCES: Record<SocialToolName, SocialSource> = {
  search_x_posts: SocialSource.X,
  search_reddit_posts: SocialSource.REDDIT,
  search_linkedin_posts: SocialSource.LINKEDIN,
  get_linkedin_person_activity: SocialSource.LINKEDIN,
  get_linkedin_company_posts: SocialSource.LINKEDIN,
  search_instagram_posts: SocialSource.INSTAGRAM,
  search_tiktok_posts: SocialSource.TIKTOK,
  search_podcast_episodes: SocialSource.PODCAST,
  search_youtube_videos: SocialSource.YOUTUBE,
  get_youtube_channel_videos: SocialSource.YOUTUBE,
};
