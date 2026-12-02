import {
  MonitorDto,
  MonitorEventDto,
  MonitorLinkedInPost,
  MonitorNewsletterDto,
  MonitorPodcastEpisode,
  MonitorRedditPost,
  MonitorShortVideoPost,
  MonitorSummaryDto,
  MonitorXPost,
  MonitorYoutubeVideo
} from "../../../types/monitors";
import { createPaginationHeader } from "./formatting";
import {
  formatSchedulePolicySummary,
  toLocalSchedulePolicyForDisplay
} from "./schedule-timezone";

const MAX_TOOL_OUTPUT_CHARS = 40_000;
const MAX_MONITOR_CONFIG_CHARS = 16_000;
const MAX_EVENT_DATA_CHARS = 6_000;
const MAX_NEWSLETTER_CONTENT_CHARS = 8_000;
const MAX_SUMMARY_CHARS = 5_000;
const MAX_ARTICLES_PER_ITEM = 5;
const MAX_STORIES_PER_ITEM = 5;
const MAX_SOCIAL_SOURCES_PER_ITEM = 10;
const MAX_SOCIAL_SNIPPET_CHARS = 240;

function truncate(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}… [truncated ${value.length - maxChars} characters]`;
}

// Attribute values are delimiter-sensitive, so they are fully escaped. Text
// content is emitted verbatim so JSON stays valid for round-tripping into
// update_monitor and newsletter markdown stays readable.
function escapeAttribute(
  value: string | number | boolean | null | undefined
): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function text(value: string | number | boolean | null | undefined): string {
  return String(value ?? "");
}

function formatJsonWithinLimit(
  value: unknown,
  maxChars: number
): { json: string; notice?: string } {
  const json = JSON.stringify(value, null, 2);
  if (json.length <= maxChars) {
    return { json };
  }

  return {
    json: JSON.stringify(
      {
        _truncated: true,
        _originalCharacterCount: json.length,
        _message:
          "Configuration exceeds the display limit and was omitted to prevent unsafe updates."
      },
      null,
      2
    ),
    notice:
      "Configuration was omitted in full. Do not use this placeholder as an update_monitor payload; update only explicitly requested fields."
  };
}

function formatJson(value: unknown, maxChars: number): string {
  return formatJsonWithinLimit(value, maxChars).json;
}

function joinWithinLimit(
  header: string,
  openingTag: string,
  sections: string[],
  closingTag: string
): string {
  let output = `${header}\n${openingTag}\n`;
  let included = 0;

  for (const section of sections) {
    if (
      output.length + section.length + closingTag.length >
      MAX_TOOL_OUTPUT_CHARS
    ) {
      break;
    }
    output += `${section}\n`;
    included += 1;
  }

  if (included < sections.length) {
    output += `<truncated>${sections.length - included} additional results omitted from this response. Request a smaller page or the next page.</truncated>\n`;
  }

  return `${output}${closingTag}`;
}

function formatMonitorSummary(monitor: MonitorDto): string {
  return `<monitor uuid="${escapeAttribute(monitor.uuid)}">
Name: ${text(monitor.name)}
Status: ${text(monitor.status)}
Classification: ${text(monitor.classificationType)}
Objective: ${text(monitor.monitoringObjective)}
Created At: ${text(monitor.createdAt)}
Updated At: ${text(monitor.updatedAt)}
</monitor>`;
}

export function formatMonitorList(
  monitors: MonitorDto[],
  total: number,
  page: number,
  size: number
): string {
  return joinWithinLimit(
    createPaginationHeader(total, page, size, "monitors"),
    "<monitors>",
    monitors.map(formatMonitorSummary),
    "</monitors>"
  );
}

export function formatMonitorDetail(monitor: MonitorDto): string {
  const scheduleDisplay = toLocalSchedulePolicyForDisplay(monitor.schedulePolicy);
  const scheduleSummary = formatSchedulePolicySummary(scheduleDisplay?.policy);

  const configuration = {
    prompt: monitor.prompt,
    dataSchema: monitor.dataSchema,
    newsletterConfig: monitor.newsletterConfig,
    entityGroups: monitor.entityGroups,
    query: monitor.query,
    xQuery: monitor.xQuery ?? null,
    redditQuery: monitor.redditQuery ?? null,
    linkedInQuery: monitor.linkedInQuery ?? null,
    instagramQuery: monitor.instagramQuery ?? null,
    tiktokQuery: monitor.tiktokQuery ?? null,
    podcastQuery: monitor.podcastQuery ?? null,
    youtubeQuery: monitor.youtubeQuery ?? null,
    schedulePolicy: scheduleDisplay?.policy ?? null,
    watchlistId: monitor.watchlistId,
    contactPointIds: monitor.contactPointIds
  };

  const { json: configurationJson, notice: configurationNotice } =
    formatJsonWithinLimit(configuration, MAX_MONITOR_CONFIG_CHARS);

  return `<monitor uuid="${escapeAttribute(monitor.uuid)}">
Name: ${text(monitor.name)}
Status: ${text(monitor.status)}
Classification: ${text(monitor.classificationType)}
Objective: ${text(monitor.monitoringObjective)}
Created At: ${text(monitor.createdAt)}
Updated At: ${text(monitor.updatedAt)}${
    scheduleSummary ? `\nSchedule: ${text(scheduleSummary)}` : ""
  }${
    scheduleDisplay?.displayNote
      ? `\n<scheduleNote>${text(scheduleDisplay.displayNote)}</scheduleNote>`
      : ""
  }
<configuration>
${configurationJson}
</configuration>${configurationNotice ? `\n<truncated>${text(configurationNotice)}</truncated>` : ""}
</monitor>`;
}

interface FormattedSocialSource {
  channel: string;
  id: string;
  url?: string | null;
  author?: string | null;
  date?: string | null;
  label: string;
}

function normalizeSnippet(value: string | null | undefined): string {
  if (!value) return "";
  return truncate(value.replace(/\s+/g, " ").trim(), MAX_SOCIAL_SNIPPET_CHARS);
}

interface CollectedSocialSources {
  sources: FormattedSocialSource[];
  total: number;
}

function appendSocialChannel<T>(
  sources: FormattedSocialSource[],
  limit: number,
  collection: T[] | Record<string, T> | null | undefined,
  fallbackId: (item: T) => string,
  format: (id: string, item: T) => FormattedSocialSource
): number {
  if (!collection) return 0;
  const remaining = limit - sources.length;
  if (Array.isArray(collection)) {
    const take = Math.min(remaining, collection.length);
    for (let i = 0; i < take; i++) {
      const item = collection[i];
      sources.push(format(fallbackId(item), item));
    }
    return collection.length;
  }
  const keys = Object.keys(collection);
  const take = Math.min(remaining, keys.length);
  for (let i = 0; i < take; i++) {
    const id = keys[i];
    sources.push(format(id, collection[id]));
  }
  return keys.length;
}

function shortVideoLabel(post: MonitorShortVideoPost): string {
  const caption = normalizeSnippet(post.caption);
  if (caption) return caption;
  const transcript = normalizeSnippet(post.transcript);
  if (transcript) return transcript;
  const onScreen = post.onScreenText?.map((line) => line.trim()).filter(Boolean).join(" | ");
  return normalizeSnippet(onScreen);
}

function shortVideoAuthor(post: MonitorShortVideoPost): string | null {
  if (post.profileHandle) return `@${post.profileHandle.replace(/^@+/, "")}`;
  return post.profileDisplayName ?? null;
}

function collectSocialSources(
  item: {
    xPosts?: MonitorXPost[] | Record<string, MonitorXPost> | null;
    linkedInPosts?: MonitorLinkedInPost[] | Record<string, MonitorLinkedInPost> | null;
    redditPosts?: MonitorRedditPost[] | Record<string, MonitorRedditPost> | null;
    instagramPosts?: MonitorShortVideoPost[] | Record<string, MonitorShortVideoPost> | null;
    tiktokPosts?: MonitorShortVideoPost[] | Record<string, MonitorShortVideoPost> | null;
    podcastEpisodes?: MonitorPodcastEpisode[] | Record<string, MonitorPodcastEpisode> | null;
    youtubeVideos?: MonitorYoutubeVideo[] | Record<string, MonitorYoutubeVideo> | null;
  },
  limit = MAX_SOCIAL_SOURCES_PER_ITEM
): CollectedSocialSources {
  const sources: FormattedSocialSource[] = [];
  let total = 0;

  total += appendSocialChannel(
    sources,
    limit,
    item.xPosts,
    (p) => p.xPostId,
    (id, post) => {
      const handle = post.screenName?.replace(/^@+/, "") ?? "";
      return {
        channel: "X",
        id,
        url:
          handle && post.xPostId
            ? `https://x.com/${encodeURIComponent(handle)}/status/${encodeURIComponent(post.xPostId)}`
            : null,
        author: handle ? `@${handle}` : null,
        date: post.createdAt,
        label: normalizeSnippet(post.text)
      };
    }
  );

  total += appendSocialChannel(
    sources,
    limit,
    item.linkedInPosts,
    (p) => p.urn,
    (id, post) => ({
      channel: "LINKEDIN",
      id,
      url: post.url,
      author: post.author?.fullName ?? post.author?.username ?? null,
      date: post.postedAt,
      label: normalizeSnippet(post.text)
    })
  );

  total += appendSocialChannel(
    sources,
    limit,
    item.redditPosts,
    (p) => p.id,
    (id, post) => {
      const subreddit = post.subredditPrefixed ?? (post.subreddit ? `r/${post.subreddit}` : null);
      const author = [post.author ? `u/${post.author}` : null, subreddit]
        .filter(Boolean)
        .join(" in ");
      return {
        channel: "REDDIT",
        id,
        url: post.url,
        author: author || null,
        date: post.createdAt,
        label: normalizeSnippet(post.title || post.text)
      };
    }
  );

  total += appendSocialChannel(
    sources,
    limit,
    item.instagramPosts,
    (p) => p.id,
    (id, post) => ({
      channel: "INSTAGRAM",
      id,
      url: post.url,
      author: shortVideoAuthor(post),
      date: post.publishedAt,
      label: shortVideoLabel(post)
    })
  );

  total += appendSocialChannel(
    sources,
    limit,
    item.tiktokPosts,
    (p) => p.id,
    (id, post) => ({
      channel: "TIKTOK",
      id,
      url: post.url,
      author: shortVideoAuthor(post),
      date: post.publishedAt,
      label: shortVideoLabel(post)
    })
  );

  total += appendSocialChannel(
    sources,
    limit,
    item.podcastEpisodes,
    (p) => p.id,
    (id, episode) => ({
      channel: "PODCAST",
      id,
      url: episode.url,
      author: episode.podcastName ?? null,
      date: episode.postedAt,
      label: normalizeSnippet(
        episode.title || episode.summary || episode.excerpts?.[0]?.text
      )
    })
  );

  total += appendSocialChannel(
    sources,
    limit,
    item.youtubeVideos,
    (v) => v.id,
    (id, video) => {
      const channelAuthor =
        video.channel?.name ??
        (video.channel?.handle ? `@${video.channel.handle.replace(/^@+/, "")}` : null);
      return {
        channel: "YOUTUBE",
        id,
        url: video.url,
        author: channelAuthor,
        date: video.publishedAt,
        label: normalizeSnippet(video.title || video.excerpts?.[0]?.text)
      };
    }
  );

  return { sources, total };
}

function formatSocialSourcesBlock({ sources, total }: CollectedSocialSources): string {
  if (sources.length === 0) return "";
  const formatted = sources
    .map((source) => {
      const attrs = [
        `channel="${escapeAttribute(source.channel)}"`,
        `id="${escapeAttribute(source.id)}"`,
        source.url ? `url="${escapeAttribute(source.url)}"` : null,
        source.author ? `author="${escapeAttribute(source.author)}"` : null,
        source.date ? `date="${escapeAttribute(source.date)}"` : null
      ]
        .filter((attr): attr is string => attr !== null)
        .join(" ");
      return `<source ${attrs}>${text(source.label)}</source>`;
    })
    .join("\n");
  const omitted = total - sources.length;
  return `\n<socialSources>\n${formatted}${
    omitted > 0 ? `\n<truncated>${omitted} additional social sources omitted.</truncated>` : ""
  }\n</socialSources>`;
}

function formatEvent(event: MonitorEventDto): string {
  const articles = Object.entries(event.articles ?? {});
  const formattedArticles = articles
    .slice(0, MAX_ARTICLES_PER_ITEM)
    .map(
      ([articleId, article]) =>
        `<article id="${escapeAttribute(articleId)}" url="${escapeAttribute(article.url)}">${text(article.title)}</article>`
    )
    .join("\n");
  const omittedArticles = articles.length - MAX_ARTICLES_PER_ITEM;
  const socialSourcesBlock = formatSocialSourcesBlock(collectSocialSources(event));

  return `<event uuid="${escapeAttribute(event.uuid)}">
Event Type: ${text(event.eventType)}
Event Date: ${text(event.eventDate)}
Created At: ${text(event.createdAt)}
Summary: ${truncate(event.summary ?? "", MAX_SUMMARY_CHARS)}
Entities: ${formatJson(event.entities ?? [], 2_000)}
<data>
${formatJson(event.data ?? {}, MAX_EVENT_DATA_CHARS)}
</data>
<articles>
${formattedArticles}
${omittedArticles > 0 ? `<truncated>${omittedArticles} additional articles omitted.</truncated>` : ""}
</articles>${socialSourcesBlock}
</event>`;
}

export function formatMonitorEvents(
  events: MonitorEventDto[],
  total: number,
  page: number,
  size: number
): string {
  return joinWithinLimit(
    createPaginationHeader(total, page, size, "monitor events"),
    "<events>",
    events.map(formatEvent),
    "</events>"
  );
}

function formatNewsletter(newsletter: MonitorNewsletterDto): string {
  const articles = Object.entries(newsletter.articles ?? {});
  const formattedArticles = articles
    .slice(0, MAX_ARTICLES_PER_ITEM)
    .map(
      ([articleId, article]) =>
        `<article id="${escapeAttribute(articleId)}" url="${escapeAttribute(article.url)}">${text(article.title)}</article>`
    )
    .join("\n");
  const omittedArticles = articles.length - MAX_ARTICLES_PER_ITEM;
  const stories = Object.entries(newsletter.stories ?? {});
  const formattedStories = stories
    .slice(0, MAX_STORIES_PER_ITEM)
    .map(
      ([storyId, story]) =>
        `<story id="${escapeAttribute(storyId)}" url="${escapeAttribute(story.url)}">${text(story.title)}</story>`
    )
    .join("\n");
  const omittedStories = stories.length - MAX_STORIES_PER_ITEM;
  const socialSourcesBlock = formatSocialSourcesBlock(
    collectSocialSources(newsletter)
  );

  return `<newsletter uuid="${escapeAttribute(newsletter.uuid)}">
Title: ${text(newsletter.title)}
Created At: ${text(newsletter.createdAt)}
Updated At: ${text(newsletter.updatedAt)}
<content>
${truncate(newsletter.content, MAX_NEWSLETTER_CONTENT_CHARS)}
</content>
<articles>
${formattedArticles}
${omittedArticles > 0 ? `<truncated>${omittedArticles} additional articles omitted.</truncated>` : ""}
</articles>
<stories>
${formattedStories}
${omittedStories > 0 ? `<truncated>${omittedStories} additional stories omitted.</truncated>` : ""}
</stories>${socialSourcesBlock}
</newsletter>`;
}

export function formatMonitorNewsletters(
  newsletters: MonitorNewsletterDto[],
  total: number,
  page: number,
  size: number
): string {
  return joinWithinLimit(
    createPaginationHeader(total, page, size, "monitor newsletters"),
    "<newsletters>",
    newsletters.map(formatNewsletter),
    "</newsletters>"
  );
}

function formatSummary(summary: MonitorSummaryDto): string {
  return `<summary>
Created At: ${text(summary.createdAt)}
Updated At: ${text(summary.updatedAt)}
Text: ${truncate(summary.text, MAX_SUMMARY_CHARS)}
</summary>`;
}

export function formatMonitorSummaries(
  summaries: MonitorSummaryDto[],
  total: number,
  page: number,
  size: number
): string {
  return joinWithinLimit(
    createPaginationHeader(total, page, size, "monitor summaries"),
    "<summaries>",
    summaries.map(formatSummary),
    "</summaries>"
  );
}
