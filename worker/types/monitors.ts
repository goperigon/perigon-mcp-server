export type MonitorStatus = "DRAFT" | "ACTIVE" | "STOPPED" | "ARCHIVED";
export type MonitorClassificationType = "EVENT" | "MENTIONS" | "TOPIC";
export type MonitorSortOrder = "asc" | "desc";
export type MonitorNulls = "first" | "last";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface MonitorSchemaPropertyBase {
  description?: string;
  nullable: boolean;
  required: boolean;
}

export interface MonitorBooleanSchemaProperty extends MonitorSchemaPropertyBase {
  type: "BOOLEAN";
}

export interface MonitorDateSchemaProperty extends MonitorSchemaPropertyBase {
  type: "DATE";
}

export interface MonitorDatetimeSchemaProperty extends MonitorSchemaPropertyBase {
  type: "DATETIME";
}

export interface MonitorEnumSchemaProperty extends MonitorSchemaPropertyBase {
  type: "ENUM";
  values: string[];
}

export interface MonitorIntegerSchemaProperty extends MonitorSchemaPropertyBase {
  type: "INTEGER";
  min?: number;
  max?: number;
}

export interface MonitorNumberSchemaProperty extends MonitorSchemaPropertyBase {
  type: "NUMBER";
  min?: number;
  max?: number;
}

export interface MonitorStringSchemaProperty extends MonitorSchemaPropertyBase {
  type: "STRING";
}

export interface MonitorUrlSchemaProperty extends MonitorSchemaPropertyBase {
  type: "URL";
}

export type MonitorPrimitiveSchemaProperty =
  | MonitorBooleanSchemaProperty
  | MonitorDateSchemaProperty
  | MonitorDatetimeSchemaProperty
  | MonitorEnumSchemaProperty
  | MonitorIntegerSchemaProperty
  | MonitorNumberSchemaProperty
  | MonitorStringSchemaProperty
  | MonitorUrlSchemaProperty;

export interface MonitorObjectSchemaProperty extends MonitorSchemaPropertyBase {
  type: "OBJECT";
  allowExtra: boolean;
  shape: Record<string, MonitorPrimitiveSchemaProperty>;
}

export type MonitorArrayElementSchemaProperty =
  | MonitorPrimitiveSchemaProperty
  | MonitorObjectSchemaProperty;

export interface MonitorArraySchemaProperty extends MonitorSchemaPropertyBase {
  type: "ARRAY";
  element: MonitorArrayElementSchemaProperty;
}

export type MonitorDataSchemaProperty =
  | MonitorArrayElementSchemaProperty
  | MonitorArraySchemaProperty;

export interface MonitorDataSchema {
  version: "V1";
  allowExtra: boolean;
  schema: Record<string, MonitorDataSchemaProperty>;
}

export interface MonitorNewsletterConfig {
  citations: boolean;
  storyCitationResolvingType: "STORY" | "TOP_ARTICLE";
}

export interface MonitorEntityGroup {
  groupReference: string;
  description?: string;
}

export interface MonitorScheduleInterval {
  hour: number;
  minute: number;
  days?: string[];
  daysOfMonth?: number[];
  scheduleType: "WEEKLY" | "MONTHLY";
}

export interface MonitorSchedulePolicy {
  intervals: MonitorScheduleInterval[];
  timezoneId: string;
}

export type MonitorQuery = Record<string, JsonValue>;

export type MonitorXSearchType = "TOP" | "LATEST" | "MEDIA";

export type MonitorLinkedInContentType =
  | "PHOTOS"
  | "VIDEOS"
  | "JOBS"
  | "LIVE_VIDEOS"
  | "DOCUMENTS";

/** A blank `query` turns the channel off. */
export interface MonitorXQuery {
  version: "V1";
  query: string | string[];
  searchType: MonitorXSearchType;
}

/** A blank `query` turns the channel off. */
export interface MonitorRedditQuery {
  version: "V1";
  query: string | string[];
  subreddit?: string | null;
}

/** Active with a keyword, an author title, or any ID filter; `contentType` alone is not enough. */
export interface MonitorLinkedInQuery {
  version: "V1";
  keyword?: string | string[] | null;
  contentType?: MonitorLinkedInContentType | null;
  authorTitle?: string | null;
  mentionsOrganization?: number[] | null;
  fromMember?: string[] | null;
  fromCompany?: number[] | null;
  mentionsMember?: string[] | null;
  authorCompany?: number[] | null;
  authorIndustry?: number[] | null;
}

export type MonitorKeywordMatchMode = "ALL_WORDS" | "EXACT_PHRASE";
export type MonitorKeywordSearchField =
  | "CAPTION"
  | "TRANSCRIPT"
  | "ON_SCREEN_TEXT"
  | "HASHTAGS";
export type MonitorPodcastSearchField =
  | "TRANSCRIPTION"
  | "TITLE"
  | "DESCRIPTION";

/** Keyword/handle-based monitor query for Instagram posts and reels. */
export interface MonitorInstagramQuery {
  version: number;
  keywords?: string[] | null;
  matchMode?: MonitorKeywordMatchMode | null;
  handles?: string[] | null;
  excludeHandles?: string[] | null;
  language?: string | null;
  country?: string | null;
  searchFields?: MonitorKeywordSearchField[] | null;
  excludeKeywords?: string[] | null;
  excludeLinkOnlyMatches?: boolean | null;
}

/** Keyword/handle-based monitor query for TikTok videos and photo posts. */
export interface MonitorTikTokQuery {
  version: number;
  keywords?: string[] | null;
  matchMode?: MonitorKeywordMatchMode | null;
  handles?: string[] | null;
  excludeHandles?: string[] | null;
  language?: string | null;
  country?: string | null;
  searchFields?: MonitorKeywordSearchField[] | null;
  excludeKeywords?: string[] | null;
  excludeLinkOnlyMatches?: boolean | null;
}

/** Transcript/title/description monitor query for podcast episodes. */
export interface MonitorPodcastQuery {
  version: "V1";
  query: string | string[];
  language?: string | null;
  searchFields?: MonitorPodcastSearchField[] | null;
  hasGuests?: boolean | null;
  hasSponsors?: boolean | null;
}

/** YouTube search/channel monitor query for videos and optional Shorts. */
export interface MonitorYoutubeQuery {
  version: "V1";
  query?: string | string[] | null;
  channelHandles?: string[] | null;
  language?: string | null;
  region?: string | null;
  duration?: "UNDER_3_MIN" | "BETWEEN_3_AND_20_MIN" | "OVER_20_MIN" | null;
  includeShorts?: boolean;
}

/** `Removal` is `null` on updates, where `null` stops monitoring that channel. */
export interface MonitorSocialQueries<Removal extends null = never> {
  xQuery?: MonitorXQuery | Removal;
  redditQuery?: MonitorRedditQuery | Removal;
  linkedInQuery?: MonitorLinkedInQuery | Removal;
  instagramQuery?: MonitorInstagramQuery | Removal;
  tiktokQuery?: MonitorTikTokQuery | Removal;
  podcastQuery?: MonitorPodcastQuery | Removal;
  youtubeQuery?: MonitorYoutubeQuery | Removal;
}

export interface MonitorCreateRequest extends MonitorSocialQueries {
  name: string;
  status: "ACTIVE" | "DRAFT";
  classificationType: MonitorClassificationType;
  monitoringObjective: string;
  prompt?: string;
  dataSchema: MonitorDataSchema;
  newsletterConfig?: MonitorNewsletterConfig;
  entityGroups?: MonitorEntityGroup[];
  /** Omitted for a monitor without news. */
  query?: MonitorQuery;
  schedulePolicy?: MonitorSchedulePolicy;
  watchlistId?: number;
  contactPointIds?: string[];
}

export interface MonitorUpdateRequest extends MonitorSocialQueries<null> {
  name?: string;
  classificationType?: MonitorClassificationType;
  monitoringObjective?: string;
  prompt?: string | null;
  dataSchema?: MonitorDataSchema;
  newsletterConfig?: MonitorNewsletterConfig | null;
  entityGroups?: MonitorEntityGroup[];
  /** `null` stops monitoring news. */
  query?: MonitorQuery | null;
  schedulePolicy?: MonitorSchedulePolicy | null;
  watchlistId?: number | null;
  contactPointIds?: string[];
}

export interface MonitorDto {
  uuid: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status: MonitorStatus;
  classificationType: MonitorClassificationType | null;
  monitoringObjective: string | null;
  prompt: string | null;
  dataSchema: MonitorDataSchema | null;
  newsletterConfig: MonitorNewsletterConfig | null;
  entityGroups: MonitorEntityGroup[];
  query: MonitorQuery | null;
  xQuery?: MonitorXQuery | null;
  redditQuery?: MonitorRedditQuery | null;
  linkedInQuery?: MonitorLinkedInQuery | null;
  instagramQuery?: MonitorInstagramQuery | null;
  tiktokQuery?: MonitorTikTokQuery | null;
  podcastQuery?: MonitorPodcastQuery | null;
  youtubeQuery?: MonitorYoutubeQuery | null;
  schedulePolicy: MonitorSchedulePolicy | null;
  watchlistId: number | null;
  contactPointIds: string[];
}

export interface MonitorArticlePartialDto {
  title: string | null;
  url: string | null;
  domain: string | null;
  pubDate: string | null;
  sourceFavicon: string | null;
  highlights: Record<string, string[]> | null;
}

export interface MonitorMatchedEntityDto {
  name: string;
  type: string;
  domain: string | null;
}

export interface MonitorXPost {
  xPostId: string;
  screenName: string;
  text: string;
  createdAt?: string | null;
}

export interface MonitorLinkedInPost {
  urn: string;
  url: string;
  text: string;
  postedAt?: string | null;
  author?: {
    fullName?: string | null;
    username?: string | null;
  } | null;
}

export interface MonitorRedditPost {
  id: string;
  title: string;
  text?: string | null;
  author?: string | null;
  subreddit?: string | null;
  subredditPrefixed?: string | null;
  url: string;
  createdAt?: string | null;
}

export interface MonitorShortVideoPost {
  id: string;
  platformId?: string | null;
  url: string;
  platformType?: string | null;
  profileHandle?: string | null;
  profileDisplayName?: string | null;
  caption?: string | null;
  transcript?: string | null;
  onScreenText?: string[] | null;
  publishedAt?: string | null;
}

export interface MonitorPodcastEpisode {
  id: string;
  podcastId?: string | null;
  podcastName?: string | null;
  title: string;
  url: string;
  postedAt?: string | null;
  summary?: string | null;
  excerpts?: Array<{ text: string; speaker?: string | null }> | null;
}

export interface MonitorYoutubeVideo {
  id: string;
  url: string;
  title: string;
  channel?: {
    id?: string | null;
    name?: string | null;
    handle?: string | null;
  } | null;
  publishedAt?: string | null;
  isShort?: boolean;
  excerpts?: Array<{ text: string }> | null;
}

export interface MonitorEventDto {
  uuid: string;
  createdAt: string;
  updatedAt: string;
  eventDate?: string;
  eventType: string;
  data: Record<string, JsonValue>;
  relatedArticleIds: string[];
  articles: Record<string, MonitorArticlePartialDto>;
  xPosts?: MonitorXPost[] | null;
  linkedInPosts?: MonitorLinkedInPost[] | null;
  redditPosts?: MonitorRedditPost[] | null;
  instagramPosts?: MonitorShortVideoPost[] | null;
  tiktokPosts?: MonitorShortVideoPost[] | null;
  podcastEpisodes?: MonitorPodcastEpisode[] | null;
  youtubeVideos?: MonitorYoutubeVideo[] | null;
  entities: MonitorMatchedEntityDto[];
  summary: string | null;
  fillbotMetadata?: JsonValue;
  fillbotScheduleAt?: string;
  fillbotLastRunAt?: string;
  fillbotStatus?: "PENDING" | "IN_PROGRESS" | "COMPLETE" | "EXHAUSTED";
  duplicate?: boolean;
}

export interface MonitorNewsletterStoryPartialDto {
  slug: string | null;
  url: string | null;
  title: string | null;
  sourceFavicon: string | null;
  updatedAt: string | null;
  createdAt: string | null;
}

export interface MonitorNewsletterDto {
  uuid: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  content: string;
  articles: Record<string, MonitorArticlePartialDto>;
  stories: Record<string, MonitorNewsletterStoryPartialDto>;
  xPosts?: Record<string, MonitorXPost> | null;
  linkedInPosts?: Record<string, MonitorLinkedInPost> | null;
  redditPosts?: Record<string, MonitorRedditPost> | null;
  instagramPosts?: Record<string, MonitorShortVideoPost> | null;
  tiktokPosts?: Record<string, MonitorShortVideoPost> | null;
  podcastEpisodes?: Record<string, MonitorPodcastEpisode> | null;
  youtubeVideos?: Record<string, MonitorYoutubeVideo> | null;
}

export interface MonitorSummaryDto {
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonitorTableResult<T> {
  total: number;
  data: T[];
}

export interface MonitorSingleResult<T> {
  data: T;
}

export interface MonitorPaginationParams {
  page: number;
  size: number;
  sortBy: string;
  sortOrder: MonitorSortOrder;
  nulls?: MonitorNulls;
}

export interface MonitorListParams extends MonitorPaginationParams {
  uuid?: string[];
  name?: string;
  status?: MonitorStatus[];
  classificationType?: MonitorClassificationType[];
}

export interface MonitorOutputListParams extends MonitorPaginationParams {
  from?: string;
  to?: string;
}

export interface MonitorEventListParams extends MonitorOutputListParams {
  eventType?: string;
}

export interface MonitorNewsletterListParams extends MonitorOutputListParams {
  title?: string;
}
