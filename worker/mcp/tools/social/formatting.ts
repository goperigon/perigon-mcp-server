import type {
  SocialKeywordPost,
  SocialLinkedInFeedPost,
  SocialSearchResult,
} from "../../../types/social";
import {
  formatCompactNumber,
  optionalMediaLine,
  sanitizeImageUrl,
  type ResultsViewItem,
} from "../utils/results-view";

/** Post bodies (especially Reddit and LinkedIn) can run to thousands of characters. */
const MAX_TEXT_CHARS = 1500;

export const SOCIAL_QUOTA_NOTE =
  "Costs credits on credit plans (see get_api_access), else uses the social or request quota.";

export function truncateText(
  text: string | null | undefined,
  maxChars: number = MAX_TEXT_CHARS,
): string {
  const trimmed = text?.trim();
  if (!trimmed) return "N/A";
  return trimmed.length > maxChars
    ? `${trimmed.slice(0, maxChars)}… [truncated]`
    : trimmed;
}

/** `likes 4, reposts 2`, skipping metrics the provider did not return. */
export function formatMetrics(
  metrics: Array<[label: string, value: number | null | undefined]>,
): string {
  const parts = metrics
    .filter(([, value]) => value != null)
    .map(([label, value]) => `${label} ${value}`);
  return parts.length > 0 ? parts.join(", ") : "N/A";
}

export function resultHeader(
  result: SocialSearchResult<unknown>,
  itemType: string,
): string {
  return `Returned ${result.results.length} ${itemType}.`;
}

/** How to fetch the next page; pagination state never survives a change of the other arguments. */
export function cursorFooter(result: SocialSearchResult<unknown>): string {
  return result.nextCursor
    ? `More results: call again with cursor="${result.nextCursor}" and identical other arguments.`
    : "No more results.";
}

export function offsetFooter(result: SocialSearchResult<unknown>): string {
  return result.nextOffset != null
    ? `More results: call again with offset=${result.nextOffset} and identical other arguments.`
    : "No more results.";
}

export function pageFooter(result: SocialSearchResult<unknown>): string {
  return result.nextPage != null
    ? `More results: call again with page=${result.nextPage} and identical other arguments.`
    : "No more results.";
}

export function formatKeywordPost(
  post: SocialKeywordPost,
  tag: "instagram_post" | "tiktok_post",
): string {
  const attrs = [
    `id="${post.id}"`,
    `url="${post.url}"`,
    post.platformType ? `type="${post.platformType}"` : null,
    post.profileHandle ? `author="@${post.profileHandle}"` : null,
    post.publishedAt ? `published_at="${post.publishedAt}"` : null,
  ].filter(Boolean);
  const creatorDetails = [
    post.profileDisplayName,
    post.profileVerified ? "verified" : null,
    post.profileFollowersCount != null
      ? `${post.profileFollowersCount} followers`
      : null,
  ].filter(Boolean);
  const audio = [post.audioTitle, post.audioAuthor].filter(Boolean).join(" — ");
  const thumbnailLine = optionalMediaLine("Thumbnail URL", post.thumbnailUrl);
  const lines = [`<${tag} ${attrs.join(" ")}>`];
  if (creatorDetails.length > 0) {
    lines.push(`Creator: ${creatorDetails.join(" · ")}`);
  }
  if (post.matchedFields && post.matchedFields.length > 0) {
    lines.push(`Matched in: ${post.matchedFields.join(", ")}`);
  }
  if (post.matchedSnippets && post.matchedSnippets.length > 0) {
    lines.push(`Matched snippets: ${truncateText(post.matchedSnippets.join(" | "))}`);
  }
  if (post.caption?.trim()) {
    lines.push(`Caption: ${truncateText(post.caption)}`);
  }
  if (post.transcript?.trim()) {
    lines.push(`Transcript: ${truncateText(post.transcript)}`);
  }
  if (post.transcriptLanguages && post.transcriptLanguages.length > 0) {
    lines.push(
      `Transcript languages: ${post.transcriptLanguages.join(", ")}${post.mixedLanguage ? " (mixed-language)" : ""}`,
    );
  }
  if (post.onScreenText && post.onScreenText.length > 0) {
    lines.push(`On-screen text: ${truncateText(post.onScreenText.join(" | "))}`);
  }
  if (post.hashtags && post.hashtags.length > 0) {
    lines.push(`Hashtags: ${post.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")}`);
  }
  if (audio) {
    lines.push(`Audio: ${audio}`);
  }
  if (thumbnailLine) {
    lines.push(thumbnailLine);
  }
  lines.push(
    `Engagement: ${formatMetrics([
      ["views", post.viewsCount],
      ["likes", post.likesCount],
      ["comments", post.commentsCount],
      ["shares", post.sharesCount],
    ])}`,
  );
  lines.push(`</${tag}>`);
  return lines.join("\n");
}

export function keywordPostToViewItem(
  post: SocialKeywordPost,
  platform: "Instagram" | "TikTok",
): ResultsViewItem {
  const handle = post.profileHandle ? `@${post.profileHandle}` : undefined;
  const authorTitle =
    [post.profileDisplayName, handle].filter(Boolean).join(" · ") || platform;
  return {
    id: post.id,
    title: authorTitle,
    subtitle: post.platformType
      ? `${platform} ${post.platformType.toLowerCase()}`
      : platform,
    description:
      post.caption?.trim() ||
      post.matchedSnippets?.[0] ||
      post.transcript?.trim() ||
      undefined,
    url: post.url,
    imageUrl: sanitizeImageUrl(post.thumbnailUrl),
    imageShape: "landscape",
    date: post.publishedAt ?? undefined,
    badge: platform,
    metrics: [
      ...(post.viewsCount != null
        ? [{ label: "views", value: formatCompactNumber(post.viewsCount) }]
        : []),
      ...(post.likesCount != null
        ? [{ label: "likes", value: formatCompactNumber(post.likesCount) }]
        : []),
      ...(post.commentsCount != null
        ? [{ label: "comments", value: formatCompactNumber(post.commentsCount) }]
        : []),
    ],
    tags: post.hashtags?.slice(0, 4).map((h) => `#${h.replace(/^#/, "")}`),
  };
}

export function formatLinkedInFeedPost(
  post: SocialLinkedInFeedPost,
  tag = "linkedin_post",
): string {
  const attrs = [
    post.activityType ? `activity_type="${post.activityType}"` : null,
    post.url ? `url="${post.url}"` : null,
    post.createdAt ? `created_at="${post.createdAt}"` : null,
  ].filter(Boolean);
  const author = post.author;
  const lines = [`<${tag}${attrs.length > 0 ? ` ${attrs.join(" ")}` : ""}>`];
  if (author) {
    const authorDetails = [author.occupation, author.type]
      .filter(Boolean)
      .join(", ");
    lines.push(
      `Author: ${author.name ?? author.publicIdentifier ?? "N/A"}${authorDetails ? ` (${authorDetails})` : ""}${author.url ? ` ${author.url}` : ""}`,
    );
  }
  if (post.text) lines.push(`Text: ${truncateText(post.text)}`);
  if (post.comment?.text) {
    lines.push(`Comment: ${truncateText(post.comment.text)}`);
  }
  if (post.reactionText) lines.push(`Reaction: ${post.reactionText}`);
  if (post.isRepost) {
    lines.push(
      `Repost of: ${post.originalPostUrl ?? post.sharedPost?.url ?? "N/A"}`,
    );
  }
  lines.push(
    `Engagement: ${formatMetrics([
      ["likes", post.likes],
      ["comments", post.comments],
      ["shares", post.shares],
    ])}`,
  );
  if (post.attachmentTypes && post.attachmentTypes.length > 0) {
    lines.push(`Attachments: ${post.attachmentTypes.join(", ")}`);
  }
  if (post.sharedPost) {
    lines.push(formatLinkedInFeedPost(post.sharedPost, "shared_post"));
  }
  lines.push(`</${tag}>`);
  return lines.join("\n");
}

export function formatLinkedInFeed(
  result: SocialSearchResult<SocialLinkedInFeedPost>,
  itemType: string,
): string {
  return [
    resultHeader(result, itemType),
    ...result.results.map((post) => formatLinkedInFeedPost(post)),
    cursorFooter(result),
  ].join("\n\n");
}
