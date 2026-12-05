/**
 * Request params and response DTOs of the `/v1/social/*` endpoints
 * (business-api-server: com.gawq.api.rest.social.SocialController). Enum
 * params are sent as the API's uppercase enum names.
 */

export interface SocialSearchResult<T> {
  status: number;
  numResults: number;
  results: T[];
  /** Cursor-paginated endpoints (X, Reddit, LinkedIn feeds, YouTube). */
  nextCursor?: string | null;
  /** Page-paginated endpoints (LinkedIn post search, Podcasts). */
  nextPage?: number | null;
  /** Offset-paginated endpoints (Instagram, TikTok). */
  nextOffset?: number | null;
}

export type XSearchType = "TOP" | "LATEST" | "MEDIA";

export interface XPostSearchParams {
  q: string;
  searchType?: XSearchType;
  cursor?: string;
}

export interface SocialXPost {
  id: string;
  url: string;
  text?: string | null;
  lang?: string | null;
  createdAt?: string | null;
  author: { screenName: string; avatarUrl?: string | null };
  views?: number | null;
  likes?: number | null;
  reposts?: number | null;
  replies?: number | null;
  quotes?: number | null;
  bookmarks?: number | null;
  photoUrls?: string[] | null;
  videoUrls?: string[] | null;
}

export type RedditSort = "RELEVANCE" | "HOT" | "TOP" | "NEW" | "COMMENTS";
export type RedditTime = "HOUR" | "DAY" | "WEEK" | "MONTH" | "YEAR" | "ALL";

export interface RedditPostSearchParams {
  q: string;
  subreddit?: string;
  sort?: RedditSort;
  time?: RedditTime;
  cursor?: string;
}

export interface SocialRedditPost {
  id: string;
  fullname?: string | null;
  title?: string | null;
  text?: string | null;
  author?: string | null;
  subreddit?: string | null;
  subredditPrefixed?: string | null;
  subredditSubscribers?: number | null;
  url?: string | null;
  linkUrl?: string | null;
  domain?: string | null;
  flair?: string | null;
  postHint?: string | null;
  score?: number | null;
  upvotes?: number | null;
  upvoteRatio?: number | null;
  numComments?: number | null;
  numCrossposts?: number | null;
  totalAwardsReceived?: number | null;
  createdAt?: string | null;
  isVideo?: boolean | null;
  isSelf?: boolean | null;
  over18?: boolean | null;
  spoiler?: boolean | null;
  stickied?: boolean | null;
  locked?: boolean | null;
  archived?: boolean | null;
  thumbnail?: string | null;
}

export type LinkedInSortBy = "DATE_POSTED" | "RELEVANCE";
export type LinkedInDatePosted = "PAST_24H" | "PAST_WEEK" | "PAST_MONTH";
export type LinkedInContentType =
  | "PHOTOS"
  | "VIDEOS"
  | "JOBS"
  | "LIVE_VIDEOS"
  | "DOCUMENTS";

export interface LinkedInPostSearchParams {
  q: string;
  sortBy?: LinkedInSortBy;
  datePosted?: LinkedInDatePosted;
  contentType?: LinkedInContentType;
  authorTitle?: string;
  page?: number;
}

export interface SocialLinkedInPost {
  urn: string;
  url?: string | null;
  text?: string | null;
  postedAt?: string | null;
  reposted?: boolean | null;
  author?: {
    id?: string | null;
    fullName?: string | null;
    username?: string | null;
    type?: string | null;
    url?: string | null;
    urn?: string | null;
    profilePictureUrl?: string | null;
  } | null;
  reactions?: number | null;
  likes?: number | null;
  empathy?: number | null;
  appreciation?: number | null;
  praise?: number | null;
  interest?: number | null;
  funny?: number | null;
  maybe?: number | null;
  comments?: number | null;
}

export type LinkedInPersonActivityType = "POSTS" | "COMMENTS" | "REACTIONS";
export type LinkedInCompanyPostsType = "ALL" | "ARTICLES" | "DOCUMENTS";

export interface LinkedInFeedParams<TType extends string> {
  url: string;
  type?: TType;
  cursor?: string;
}

export interface SocialLinkedInFeedPost {
  activityType?: string | null;
  urn?: string | null;
  url?: string | null;
  shareUrl?: string | null;
  text?: string | null;
  createdAt?: string | null;
  isRepost?: boolean | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  reactions?: Array<{ reactionType: string; count?: number | null }> | null;
  attachmentTypes?: string[] | null;
  author?: {
    name?: string | null;
    publicIdentifier?: string | null;
    occupation?: string | null;
    type?: string | null;
    url?: string | null;
    followers?: number | null;
  } | null;
  sharedPost?: SocialLinkedInFeedPost | null;
  originalPostUrl?: string | null;
  comment?: {
    urn?: string | null;
    url?: string | null;
    text?: string | null;
    createdAt?: string | null;
    likes?: number | null;
  } | null;
  reactionText?: string | null;
}

export type KeywordPostMatchMode = "ALL_WORDS" | "EXACT_PHRASE";
export type KeywordPostSearchField =
  | "CAPTION"
  | "TRANSCRIPT"
  | "ON_SCREEN_TEXT"
  | "HASHTAGS";

export type KeywordPostSort =
  | "PUBLISHED_AT"
  | "VIEWS"
  | "LIKES"
  | "FOLLOWERS";

export interface KeywordPostSearchParams {
  keywords?: string[];
  matchMode?: KeywordPostMatchMode;
  handles?: string[];
  excludeHandles?: string[];
  language?: string;
  country?: string;
  searchFields?: KeywordPostSearchField[];
  excludeKeywords?: string[];
  excludeLinkOnlyMatches?: boolean;
  sort?: KeywordPostSort;
  from?: string;
  to?: string;
  offset?: number;
  limit?: number;
}

export type InstagramPostSearchParams = KeywordPostSearchParams;
export type TikTokPostSearchParams = KeywordPostSearchParams;

export interface SocialKeywordPost {
  id: string;
  platformId: string;
  url: string;
  platformType?: string | null;
  profileHandle?: string | null;
  profileDisplayName?: string | null;
  profileVerified?: boolean | null;
  profileFollowersCount?: number | null;
  caption?: string | null;
  hashtags?: string[] | null;
  transcript?: string | null;
  transcriptLanguages?: string[] | null;
  mixedLanguage?: boolean | null;
  onScreenText?: string[] | null;
  matchedFields?: string[] | null;
  matchedSnippets?: string[] | null;
  audioTitle?: string | null;
  audioAuthor?: string | null;
  viewsCount?: number | null;
  likesCount?: number | null;
  commentsCount?: number | null;
  sharesCount?: number | null;
  publishedAt?: string | null;
  thumbnailUrl?: string | null;
}

export type SocialInstagramPost = SocialKeywordPost;
export type SocialTikTokPost = SocialKeywordPost;

export type PodcastEpisodeSort = "POSTED_AT" | "RELEVANCE";
export type PodcastSearchField = "TRANSCRIPTION" | "TITLE" | "DESCRIPTION";

export interface PodcastEpisodeSearchParams {
  q: string;
  from?: string;
  to?: string;
  language?: string;
  searchFields?: PodcastSearchField[];
  podcastIds?: string[];
  categoryIds?: string[];
  minDurationSec?: number;
  hasGuests?: boolean;
  hasSponsors?: boolean;
  sort?: PodcastEpisodeSort;
  page?: number;
}

export interface SocialPodcastEpisodeHighlight {
  field: "TRANSCRIPT" | "TITLE" | "DESCRIPTION";
  text: string;
}

export interface SocialPodcastEpisode {
  id: string;
  title?: string | null;
  url?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  postedAt?: string | null;
  durationSec?: number | null;
  podcast?: {
    id: string;
    name?: string | null;
    url?: string | null;
  } | null;
  appleUrl?: string | null;
  spotifyUrl?: string | null;
  youtubeUrl?: string | null;
  summary?: string | null;
  hosts?: string[] | null;
  guests?: string[] | null;
  highlights?: SocialPodcastEpisodeHighlight[] | null;
}

export type YoutubeUploadDate =
  | "TODAY"
  | "THIS_WEEK"
  | "THIS_MONTH"
  | "THIS_YEAR";
export type YoutubeSort = "RELEVANCE" | "POPULAR";
export type YoutubeVideoType = "VIDEOS" | "SHORTS";

export type YoutubeChannelVideosSort = "LATEST" | "POPULAR";
export type YoutubeDuration =
  | "UNDER_3_MIN"
  | "BETWEEN_3_AND_20_MIN"
  | "OVER_20_MIN";

export interface YoutubeVideoSearchParams {
  q: string;
  uploadDate?: YoutubeUploadDate;
  from?: string;
  to?: string;
  sort?: YoutubeSort;
  type?: YoutubeVideoType;
  region?: string;
  duration?: YoutubeDuration;
  cursor?: string;
}

export interface YoutubeChannelVideosParams {
  handle?: string;
  channelId?: string;
  sort?: YoutubeChannelVideosSort;
  cursor?: string;
}

export interface SocialYoutubeVideo {
  id: string;
  url: string;
  title?: string | null;
  description?: string | null;
  thumbnailUrl?: string | null;
  publishedAt?: string | null;
  publishedTimeText?: string | null;
  durationSec?: number | null;
  viewCount?: number | null;
  likeCount?: number | null;
  isShort: boolean;
  channel?: {
    id: string;
    name?: string | null;
    handle?: string | null;
    url?: string | null;
  } | null;
}
