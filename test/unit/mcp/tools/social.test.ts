import { describe, expect, spyOn, test } from "bun:test";
import { HttpError } from "../../../../worker/types/types";
import {
  instagramPostsArgs,
  searchInstagramPosts,
} from "../../../../worker/mcp/tools/social/instagram-posts";
import {
  getLinkedInCompanyPosts,
  getLinkedInPersonActivity,
  linkedInCompanyPostsArgs,
  linkedInPersonActivityArgs,
} from "../../../../worker/mcp/tools/social/linkedin-feeds";
import {
  linkedInPostsArgs,
  searchLinkedInPosts,
} from "../../../../worker/mcp/tools/social/linkedin-posts";
import {
  podcastEpisodesArgs,
  searchPodcastEpisodes,
} from "../../../../worker/mcp/tools/social/podcast-episodes";
import {
  redditPostsArgs,
  searchRedditPosts,
} from "../../../../worker/mcp/tools/social/reddit-posts";
import {
  searchTikTokPosts,
  tikTokPostsArgs,
} from "../../../../worker/mcp/tools/social/tiktok-posts";
import {
  searchXPosts,
  xPostsArgs,
} from "../../../../worker/mcp/tools/social/x-posts";
import {
  getYoutubeChannelVideos,
  searchYoutubeVideos,
  youtubeChannelVideosArgs,
  youtubeVideosArgs,
} from "../../../../worker/mcp/tools/social/youtube-videos";
import {
  createMockPerigon,
  firstCallArgs,
  firstRequestOf,
} from "../../../helpers/mock-perigon";

const text = (r: any) => r.content[0].text as string;

describe("search_x_posts", () => {
  test("maps query → q, defaults searchType to LATEST, and prints the next cursor", async () => {
    const perigon = createMockPerigon({
      searchXPosts: async () => ({
        status: 200,
        numResults: 1,
        nextCursor: "c2",
        results: [
          {
            id: "1",
            url: "https://x.com/perigon/status/1",
            text: "hello",
            createdAt: "2026-10-21T10:00:00Z",
            author: { screenName: "perigon" },
            views: 1234,
            likes: 3,
            reposts: null,
            photoUrls: ["https://img.test/a.png"],
          },
        ],
      }),
    });

    const result = await searchXPosts(perigon)(
      xPostsArgs.parse({ query: " openai " }),
    );

    expect(firstCallArgs<any>(perigon.searchXPosts)).toEqual({
      q: "openai",
      searchType: "LATEST",
      cursor: undefined,
    });
    const output = text(result);
    expect(output).toContain(
      '<x_post id="1" url="https://x.com/perigon/status/1" author="@perigon"',
    );
    expect(output).toContain("Engagement: views 1234, likes 3");
    expect(output).not.toContain("reposts");
    expect(output).toContain("Media: 1 photo(s)");
    expect(output).toContain('cursor="c2"');
  });

  test("rejects queries over 512 characters", () => {
    expect(() => xPostsArgs.parse({ query: "a".repeat(513) })).toThrow();
  });

  test("empty last page → noResults", async () => {
    const perigon = createMockPerigon({
      searchXPosts: async () => ({ status: 200, numResults: 0, results: [] }),
    });
    const result = await searchXPosts(perigon)(
      xPostsArgs.parse({ query: "x" }),
    );
    expect(text(result)).toBe("No results found");
  });

  test("social quota errors get quota guidance", async () => {
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    const perigon = createMockPerigon({
      searchXPosts: async () => {
        throw new HttpError(
          403,
          JSON.stringify({
            status: 403,
            message: "The number of allowed social requests is exceeded",
          }),
        );
      },
    });
    const result = await searchXPosts(perigon)(
      xPostsArgs.parse({ query: "x" }),
    );
    expect(text(result)).toStartWith("Error: Failed to search X posts:");
    expect(text(result)).toContain("exhausted its usage quota");
    errorSpy.mockRestore();
  });
});

describe("search_reddit_posts", () => {
  test("strips r/ from subreddit and drops time unless sort=TOP", async () => {
    const perigon = createMockPerigon({
      searchRedditPosts: async () => ({
        status: 200,
        numResults: 1,
        results: [
          {
            id: "abc",
            title: "Title",
            text: "x".repeat(2000),
            author: "bob",
            subredditPrefixed: "r/devops",
            url: "https://reddit.com/r/devops/abc",
            score: 10,
            numComments: 4,
            isSelf: true,
          },
        ],
      }),
    });

    const result = await searchRedditPosts(perigon)(
      redditPostsArgs.parse({
        query: "kubernetes",
        subreddit: "r/devops",
        sort: "NEW",
        time: "WEEK",
      }),
    );

    expect(firstCallArgs<any>(perigon.searchRedditPosts)).toEqual({
      q: "kubernetes",
      subreddit: "devops",
      sort: "NEW",
      time: undefined,
      cursor: undefined,
    });
    const output = text(result);
    expect(output).toContain('subreddit="r/devops" author="u/bob"');
    expect(output).toContain("Engagement: score 10, comments 4");
    expect(output).toContain("… [truncated]");
    expect(output).toContain("No more results.");
  });

  test("keeps time with sort=TOP", async () => {
    const perigon = createMockPerigon({
      searchRedditPosts: async () => ({
        status: 200,
        numResults: 0,
        results: [],
      }),
    });
    await searchRedditPosts(perigon)(
      redditPostsArgs.parse({ query: "k8s", sort: "TOP", time: "ALL" }),
    );
    expect(firstCallArgs<any>(perigon.searchRedditPosts).time).toBe("ALL");
  });
});

describe("search_linkedin_posts", () => {
  test("forwards filters and prints the next page", async () => {
    const perigon = createMockPerigon({
      searchLinkedInPosts: async () => ({
        status: 200,
        numResults: 1,
        nextPage: 3,
        results: [
          {
            urn: "urn:li:activity:1",
            url: "https://linkedin.com/p/1",
            text: "Hi",
            author: { fullName: "Ann", type: "person" },
            likes: 5,
          },
        ],
      }),
    });

    const result = await searchLinkedInPosts(perigon)(
      linkedInPostsArgs.parse({
        query: "ai",
        sortBy: "DATE_POSTED",
        datePosted: "PAST_WEEK",
        page: 2,
      }),
    );

    expect(firstCallArgs<any>(perigon.searchLinkedInPosts)).toEqual({
      q: "ai",
      sortBy: "DATE_POSTED",
      datePosted: "PAST_WEEK",
      page: 2,
      authorTitle: undefined,
    });
    const output = text(result);
    expect(output).toContain("Author: Ann (person)");
    expect(output).toContain("page=3");
  });
});

describe("LinkedIn feeds", () => {
  const feed = {
    status: 200,
    numResults: 1,
    nextCursor: "next",
    results: [
      {
        activityType: "Repost",
        isRepost: true,
        author: { name: "Ann", occupation: "CEO" },
        sharedPost: { urn: "urn:li:activity:1", text: "Original" },
      },
    ],
  };

  test("person activity defaults type to POSTS and renders shared posts", async () => {
    const perigon = createMockPerigon({
      getLinkedInPersonActivity: async () => feed,
    });

    const result = await getLinkedInPersonActivity(perigon)(
      linkedInPersonActivityArgs.parse({
        url: "https://www.linkedin.com/in/ann",
      }),
    );

    expect(firstCallArgs<any>(perigon.getLinkedInPersonActivity)).toEqual({
      url: "https://www.linkedin.com/in/ann",
      type: "POSTS",
      cursor: undefined,
    });
    const output = text(result);
    expect(output).toContain('<linkedin_post activity_type="Repost">');
    expect(output).toContain("Author: Ann (CEO)");
    expect(output).toContain("<shared_post>");
    expect(output).toContain("Text: Original");
    expect(output).toContain('cursor="next"');
  });

  test("company posts require a URL", () => {
    expect(() => linkedInCompanyPostsArgs.parse({ url: "google" })).toThrow();
  });

  test("company not found surfaces the API message", async () => {
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    const perigon = createMockPerigon({
      getLinkedInCompanyPosts: async () => {
        throw new HttpError(
          400,
          JSON.stringify({
            status: 400,
            message:
              "Unable to fetch LinkedIn posts for this URL: Company does not exist.",
          }),
        );
      },
    });

    const result = await getLinkedInCompanyPosts(perigon)(
      linkedInCompanyPostsArgs.parse({
        url: "https://www.linkedin.com/company/missing",
      }),
    );

    expect(text(result)).toContain("Company does not exist.");
    errorSpy.mockRestore();
  });
});

describe("search_instagram_posts", () => {
  test("defaults matchMode to ALL_WORDS and formats transcript, on-screen text, and nextOffset", async () => {
    const perigon = createMockPerigon({
      searchInstagramPosts: async () => ({
        status: 200,
        numResults: 1,
        nextOffset: 20,
        results: [
          {
            id: "ig_1",
            platformId: "C8xYz",
            platformType: "reel",
            url: "https://www.instagram.com/reel/C8xYz/",
            publishedAt: "2026-11-28T18:22:00Z",
            profileHandle: "techreviewer",
            profileDisplayName: "Tech Reviewer",
            profileVerified: true,
            profileFollowersCount: 145000,
            caption: "Hands-on with AI glasses",
            transcript: "Battery life lasted eight hours.",
            transcriptLanguages: ["ja", "en"],
            mixedLanguage: true,
            onScreenText: ["Battery test: 8 hours"],
            hashtags: ["aiglasses"],
            viewsCount: 82400,
            likesCount: 5120,
          },
        ],
      }),
    });

    const result = await searchInstagramPosts(perigon)(
      instagramPostsArgs.parse({ keywords: ["AI glasses"] }),
    );

    expect(firstRequestOf(perigon, "searchInstagramPosts")).toEqual({
      keywords: ["AI glasses"],
      matchMode: "ALL_WORDS",
    });
    const output = text(result);
    expect(output).toContain('<instagram_post id="ig_1"');
    expect(output).toContain("Transcript: Battery life lasted eight hours.");
    expect(output).toContain("Transcript languages: ja, en (mixed-language)");
    expect(output).toContain("On-screen text: Battery test: 8 hours");
    expect(output).toContain("offset=20");
  });

  test("truncates oversized matchedSnippets to respect the text cap", async () => {
    const perigon = createMockPerigon({
      searchInstagramPosts: async () => ({
        status: 200,
        numResults: 1,
        results: [
          {
            id: "ig_long",
            platformId: "Long1",
            url: "https://www.instagram.com/reel/Long1/",
            matchedSnippets: ["a".repeat(1000), "b".repeat(1000)],
          },
        ],
      }),
    });

    const result = await searchInstagramPosts(perigon)(
      instagramPostsArgs.parse({ keywords: ["test"] }),
    );

    const output = text(result);
    expect(output).toContain("Matched snippets: ");
    expect(output).toContain("… [truncated]");
  });
});

describe("search_tiktok_posts", () => {
  test("passes matchMode and limit and formats TikTok post", async () => {
    const perigon = createMockPerigon({
      searchTikTokPosts: async () => ({
        status: 200,
        numResults: 1,
        results: [
          {
            id: "tt_1",
            platformId: "74410",
            platformType: "video",
            url: "https://www.tiktok.com/@evdaily/video/74410",
            publishedAt: "2026-11-29T14:05:00Z",
            profileHandle: "evdaily",
            caption: "Charging test on the new update",
            viewsCount: 194500,
            sharesCount: 910,
          },
        ],
      }),
    });

    const result = await searchTikTokPosts(perigon)(
      tikTokPostsArgs.parse({
        keywords: ["Rivian charging"],
        matchMode: "EXACT_PHRASE",
        limit: 10,
      }),
    );

    expect(firstRequestOf(perigon, "searchTikTokPosts")).toEqual({
      keywords: ["Rivian charging"],
      matchMode: "EXACT_PHRASE",
      limit: 10,
    });
    const output = text(result);
    expect(output).toContain('<tiktok_post id="tt_1"');
    expect(output).toContain("views 194500, shares 910");
    expect(output).toContain("No more results.");
  });
});

describe("search_podcast_episodes", () => {
  test("maps query → q and formats podcast summary, highlights, and nextPage", async () => {
    const perigon = createMockPerigon({
      searchPodcastEpisodes: async () => ({
        status: 200,
        numResults: 1,
        nextPage: 2,
        results: [
          {
            id: "ep_1",
            title: "AI Infrastructure in 2027",
            url: "https://example.com/ep1",
            postedAt: "2026-11-27T11:00:00Z",
            durationSec: 3420,
            podcast: { id: "pod_1", name: "Hardware Weekly" },
            hosts: ["Alex Rivera"],
            guests: ["Dana Chen"],
            summary: "Discussion on custom ASICs.",
            highlights: [
              { field: "TRANSCRIPT", text: "...inference costs dropped 40%..." },
            ],
          },
        ],
      }),
    });

    const result = await searchPodcastEpisodes(perigon)(
      podcastEpisodesArgs.parse({
        query: '"custom silicon" AND inference',
        language: "en",
        minDurationSec: 900,
      }),
    );

    expect(firstRequestOf(perigon, "searchPodcastEpisodes")).toEqual({
      q: '"custom silicon" AND inference',
      language: "en",
      minDurationSec: 900,
    });
    const output = text(result);
    expect(output).toContain('<podcast_episode id="ep_1"');
    expect(output).toContain("Podcast: Hardware Weekly (id=pod_1)");
    expect(output).toContain("[TRANSCRIPT] ...inference costs dropped 40%...");
    expect(output).toContain("page=2");
  });
});

describe("search_youtube_videos", () => {
  test("maps query → q and formats video metadata with nextCursor", async () => {
    const perigon = createMockPerigon({
      searchYoutubeVideos: async () => ({
        status: 200,
        numResults: 1,
        nextCursor: "yt_next",
        results: [
          {
            id: "vid_1",
            url: "https://www.youtube.com/watch?v=vid_1",
            isShort: false,
            title: "Q4 Semiconductor Earnings",
            description: "Full breakdown of Q4 results.",
            publishedAt: "2026-11-28T16:00:00Z",
            durationSec: 1140,
            viewCount: 48200,
            likeCount: 2150,
            channel: {
              id: "UC_1",
              name: "Chip Analyst",
              handle: "chipanalyst",
            },
          },
        ],
      }),
    });

    const result = await searchYoutubeVideos(perigon)(
      youtubeVideosArgs.parse({
        query: '"semiconductor earnings"',
        uploadDate: "THIS_WEEK",
        sort: "POPULAR",
        type: "VIDEOS",
      }),
    );

    expect(firstRequestOf(perigon, "searchYoutubeVideos")).toEqual({
      q: '"semiconductor earnings"',
      uploadDate: "THIS_WEEK",
      sort: "POPULAR",
      type: "VIDEOS",
    });
    const output = text(result);
    expect(output).toContain('<youtube_video id="vid_1"');
    expect(output).toContain('type="video"');
    expect(output).toContain("Channel: Chip Analyst (@chipanalyst)");
    expect(output).toContain('cursor="yt_next"');
  });

  test("formats SHORTS with compact metadata without missing-field errors", async () => {
    const perigon = createMockPerigon({
      searchYoutubeVideos: async () => ({
        status: 200,
        numResults: 1,
        results: [
          {
            id: "short_1",
            url: "https://www.youtube.com/watch?v=short_1",
            isShort: true,
            title: "60-second GPU benchmark",
            viewCount: 91000,
          },
        ],
      }),
    });

    const result = await searchYoutubeVideos(perigon)(
      youtubeVideosArgs.parse({
        query: "GPU benchmark",
        type: "SHORTS",
      }),
    );

    expect(firstRequestOf(perigon, "searchYoutubeVideos")).toEqual({
      q: "GPU benchmark",
      type: "SHORTS",
    });
    const output = text(result);
    expect(output).toContain('<youtube_video id="short_1"');
    expect(output).toContain('type="short"');
    expect(output).toContain("Title: 60-second GPU benchmark");
    expect(output).toContain("Engagement: views 91000");
    expect(output).not.toContain("Description:");
    expect(output).not.toContain("Channel:");
  });
});

describe("get_youtube_channel_videos", () => {
  test("forwards handle and sort, and formats video and nextCursor", async () => {
    const perigon = createMockPerigon({
      getYoutubeChannelVideos: async () => ({
        status: 200,
        numResults: 1,
        nextCursor: "chan_next",
        results: [
          {
            id: "chan_vid_1",
            url: "https://www.youtube.com/watch?v=chan_vid_1",
            isShort: false,
            title: "Channel keynote",
            publishedAt: "2026-11-28T15:00:00Z",
            viewCount: 12000,
            channel: {
              id: "UC_openai",
              name: "OpenAI",
              handle: "OpenAI",
            },
          },
        ],
      }),
    });

    const result = await getYoutubeChannelVideos(perigon)(
      youtubeChannelVideosArgs.parse({
        handle: "@OpenAI",
        sort: "POPULAR",
      }),
    );

    expect(firstRequestOf(perigon, "getYoutubeChannelVideos")).toEqual({
      handle: "@OpenAI",
      sort: "POPULAR",
    });
    const output = text(result);
    expect(output).toContain('<youtube_video id="chan_vid_1"');
    expect(output).toContain("Title: Channel keynote");
    expect(output).toContain("Channel: OpenAI (@OpenAI)");
    expect(output).toContain('cursor="chan_next"');
  });

  test("forwards channelId", async () => {
    const perigon = createMockPerigon({
      getYoutubeChannelVideos: async () => ({
        status: 200,
        numResults: 0,
        results: [],
      }),
    });

    const result = await getYoutubeChannelVideos(perigon)(
      youtubeChannelVideosArgs.parse({
        channelId: "UC_12345",
      }),
    );

    expect(firstRequestOf(perigon, "getYoutubeChannelVideos")).toEqual({
      channelId: "UC_12345",
    });
    expect(text(result)).toBe("No results found");
  });

  test("returns error when neither handle nor channelId is provided", async () => {
    const perigon = createMockPerigon();
    const result = await getYoutubeChannelVideos(perigon)(
      youtubeChannelVideosArgs.parse({}),
    );

    expect(text(result)).toContain("Provide either handle or channelId");
    expect(perigon.getYoutubeChannelVideos).not.toHaveBeenCalled();
  });

  test("preserves nextCursor when results page is empty", async () => {
    const perigon = createMockPerigon({
      getYoutubeChannelVideos: async () => ({
        status: 200,
        numResults: 0,
        nextCursor: "page_2_cursor",
        results: [],
      }),
    });

    const result = await getYoutubeChannelVideos(perigon)(
      youtubeChannelVideosArgs.parse({ handle: "OpenAI" }),
    );

    const output = text(result);
    expect(output).not.toBe("No results found");
    expect(output).toContain('cursor="page_2_cursor"');
  });
});

describe("social vendor filter forwarding", () => {
  test("forwards excludeLinkOnlyMatches and sort on Instagram and TikTok", async () => {
    const perigon = createMockPerigon({
      searchInstagramPosts: async () => ({ status: 200, numResults: 0, results: [] }),
      searchTikTokPosts: async () => ({ status: 200, numResults: 0, results: [] }),
    });

    await searchInstagramPosts(perigon)(
      instagramPostsArgs.parse({
        keywords: ["Google"],
        excludeLinkOnlyMatches: true,
        sort: "VIEWS",
      }),
    );
    expect(firstRequestOf(perigon, "searchInstagramPosts")).toMatchObject({
      keywords: ["Google"],
      excludeLinkOnlyMatches: true,
      sort: "VIEWS",
    });

    await searchTikTokPosts(perigon)(
      tikTokPostsArgs.parse({
        keywords: ["AlphaFold"],
        excludeLinkOnlyMatches: true,
        sort: "LIKES",
      }),
    );
    expect(firstRequestOf(perigon, "searchTikTokPosts")).toMatchObject({
      keywords: ["AlphaFold"],
      excludeLinkOnlyMatches: true,
      sort: "LIKES",
    });
  });

  test("forwards region and duration on YouTube and hasGuests/hasSponsors on Podcasts", async () => {
    const perigon = createMockPerigon({
      searchYoutubeVideos: async () => ({ status: 200, numResults: 0, results: [] }),
      searchPodcastEpisodes: async () => ({ status: 200, numResults: 0, results: [] }),
    });

    await searchYoutubeVideos(perigon)(
      youtubeVideosArgs.parse({
        query: "AlphaFold",
        region: "KR",
        duration: "BETWEEN_3_AND_20_MIN",
      }),
    );
    expect(firstRequestOf(perigon, "searchYoutubeVideos")).toMatchObject({
      q: "AlphaFold",
      region: "KR",
      duration: "BETWEEN_3_AND_20_MIN",
    });

    await searchPodcastEpisodes(perigon)(
      podcastEpisodesArgs.parse({
        query: "openai",
        hasGuests: true,
        hasSponsors: false,
      }),
    );
    expect(firstRequestOf(perigon, "searchPodcastEpisodes")).toMatchObject({
      q: "openai",
      hasGuests: true,
      hasSponsors: false,
    });
  });
});
