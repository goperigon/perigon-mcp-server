import { describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Perigon } from "../../../worker/lib/perigon";
import {
  RESULTS_RESOURCE_CONTENT_META,
  RESULTS_RESOURCE_URI,
  RESULTS_TOOL_META,
  RESULTS_VIEWER_HTML,
  RESULTS_VIEWER_MIME_TYPE,
} from "../../../worker/mcp/apps/results-viewer-html";
import { buildNewsToolRegisterConfig } from "../../../worker/mcp/register-tool-config";
import { toolResult } from "../../../worker/mcp/tools/utils/formatting";
import {
  resultsOutput,
  optionalMediaLine,
  sanitizeImageUrl,
  type ResultsViewPayload,
} from "../../../worker/mcp/tools/utils/results-view";
import {
  companiesTool,
  searchCompanies,
} from "../../../worker/mcp/tools/search/companies";
import {
  peopleTool,
  searchPeople,
} from "../../../worker/mcp/tools/search/people";
import {
  journalistsTool,
  searchJournalists,
} from "../../../worker/mcp/tools/search/journalists";
import {
  sourcesTool,
  searchSources,
} from "../../../worker/mcp/tools/search/sources";
import {
  newsArticlesTool,
  searchNewsArticles,
} from "../../../worker/mcp/tools/search/news-articles";
import {
  newsStoriesTool,
  searchNewsStories,
} from "../../../worker/mcp/tools/search/news-stories";
import {
  topEntitiesTool,
  getTopEntities,
} from "../../../worker/mcp/tools/search/stats-top-entities";
import {
  topPeopleTool,
  getTopPeople,
} from "../../../worker/mcp/tools/search/stats-top-people";
import {
  topCompaniesTool,
  getTopCompanies,
} from "../../../worker/mcp/tools/search/stats-top-companies";
import {
  xPostsTool,
  searchXPosts,
} from "../../../worker/mcp/tools/social/x-posts";
import {
  redditPostsTool,
  searchRedditPosts,
} from "../../../worker/mcp/tools/social/reddit-posts";
import {
  linkedInPostsTool,
  searchLinkedInPosts,
} from "../../../worker/mcp/tools/social/linkedin-posts";
import {
  instagramPostsTool,
  searchInstagramPosts,
} from "../../../worker/mcp/tools/social/instagram-posts";
import {
  podcastEpisodesTool,
  searchPodcastEpisodes,
} from "../../../worker/mcp/tools/social/podcast-episodes";
import {
  youtubeVideosTool,
  searchYoutubeVideos,
} from "../../../worker/mcp/tools/social/youtube-videos";

function viewFrom(res: { structuredContent?: Record<string, unknown> }): ResultsViewPayload {
  const { view } = resultsOutput.parse(res.structuredContent);
  if (!view) throw new Error("Missing results view");
  return view;
}

function textFrom(res: { content: Array<{ type: string; text?: string }> }): string {
  return res.content[0]?.text ?? "";
}

describe("results-view media helpers", () => {
  test("sanitizeImageUrl keeps http(s) URLs and drops invalid/placeholder tokens", () => {
    expect(sanitizeImageUrl(" https://cdn.example.com/a.png ")).toBe(
      "https://cdn.example.com/a.png",
    );
    expect(sanitizeImageUrl("http://cdn.example.com/a.jpg")).toBe(
      "http://cdn.example.com/a.jpg",
    );
    expect(sanitizeImageUrl("self")).toBeUndefined();
    expect(sanitizeImageUrl("default")).toBeUndefined();
    expect(sanitizeImageUrl("nsfw")).toBeUndefined();
    expect(sanitizeImageUrl("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeImageUrl("")).toBeUndefined();
    expect(sanitizeImageUrl(null)).toBeUndefined();
    expect(sanitizeImageUrl(undefined)).toBeUndefined();
  });

  test("optionalMediaLine omits line when URL is missing or invalid", () => {
    expect(optionalMediaLine("Image URL", null)).toBeNull();
    expect(optionalMediaLine("Thumbnail URL", "self")).toBeNull();
    expect(optionalMediaLine("Logo URL", "https://example.com/logo.png")).toBe(
      "Logo URL: https://example.com/logo.png",
    );
  });

  test("toolResult attaches structuredContent only when provided", () => {
    expect(toolResult("hello").structuredContent).toBeUndefined();
    const withView = toolResult("hello", { view: { kind: "articles", title: "A", items: [] } });
    expect(withView.structuredContent).toEqual({
      view: { kind: "articles", title: "A", items: [] },
    });
  });
});

describe("SEP-1865 results viewer resource & tool _meta", () => {
  test("viewer HTML and CSP constants follow SEP-1865", () => {
    expect(RESULTS_VIEWER_MIME_TYPE).toBe("text/html;profile=mcp-app");
    expect(RESULTS_RESOURCE_URI).toBe("ui://perigon/results-viewer/v2.html");
    expect(RESULTS_TOOL_META.ui.resourceUri).toBe(RESULTS_RESOURCE_URI);
    expect(RESULTS_RESOURCE_CONTENT_META.ui.csp.resourceDomains).not.toContain("https:");
    expect(RESULTS_VIEWER_HTML).toContain("ui/notifications/tool-result");
  });

  test("buildNewsToolRegisterConfig forwards _meta for media-enabled tools", () => {
    for (const def of [
      companiesTool,
      peopleTool,
      journalistsTool,
      sourcesTool,
      newsArticlesTool,
      newsStoriesTool,
      topEntitiesTool,
      topPeopleTool,
      topCompaniesTool,
      xPostsTool,
      redditPostsTool,
      linkedInPostsTool,
      instagramPostsTool,
      podcastEpisodesTool,
      youtubeVideosTool,
    ]) {
      const cfg = buildNewsToolRegisterConfig(def, def.description);
      expect(cfg._meta).toEqual(RESULTS_TOOL_META);
    }
  });
});

describe("entity & news tools return verified media in structuredContent", () => {
  test("search_companies emits logo URL and structuredContent.view", async () => {
    const mock = {
      searchCompanies: async () => ({
        numResults: 1,
        results: [
          {
            id: "c1",
            name: "Acme Corp",
            domains: ["acme.com"],
            logo: "https://cdn.example.com/acme.png",
            favicon: "https://cdn.example.com/acme.ico",
            industry: "Software",
            fullTimeEmployees: 1200,
          },
        ],
      }),
    } as unknown as Perigon;

    const res = await searchCompanies(mock)({ page: 0, size: 10 });
    expect(textFrom(res)).toContain("Logo URL: https://cdn.example.com/acme.png");
    const view = viewFrom(res);
    expect(view.kind).toBe("companies");
    expect(view.items[0].imageUrl).toBe("https://cdn.example.com/acme.png");
    expect(view.items[0].imageShape).toBe("logo");
  });

  test("search_people emits Image URL when present and omits N/A when absent", async () => {
    const mock = {
      searchPeople: async () => ({
        numResults: 2,
        results: [
          {
            wikidataId: "Q1",
            name: "Ada Lovelace",
            image: { url: "https://cdn.example.com/ada.jpg" },
            description: "Mathematician",
          },
          {
            wikidataId: "Q2",
            name: "Anonymous",
            image: null,
          },
        ],
      }),
    } as unknown as Perigon;

    const res = await searchPeople(mock)({ page: 0, size: 10 });
    const text = textFrom(res);
    expect(text).toContain("Image URL: https://cdn.example.com/ada.jpg");
    expect(text).not.toContain("Image URL: N/A");
    const view = viewFrom(res);
    expect(view.kind).toBe("people");
    expect(view.items[0].imageUrl).toBe("https://cdn.example.com/ada.jpg");
    expect(view.items[0].imageShape).toBe("avatar");
    expect(view.items[1].imageUrl).toBeUndefined();
  });

  test("search_journalists emits avatar imageUrl", async () => {
    const mock = {
      searchJournalistsFull: async () => ({
        numResults: 1,
        results: [
          {
            id: "j1",
            name: "Jane Reporter",
            fullName: "Jane Reporter",
            title: "Tech Correspondent",
            imageUrl: "https://cdn.example.com/jane.jpg",
            topSources: [{ name: "example.com", count: 42 }],
          },
        ],
      }),
    } as unknown as Perigon;

    const res = await searchJournalists(mock)({ page: 0, size: 10 });
    expect(textFrom(res)).toContain("Image URL: https://cdn.example.com/jane.jpg");
    const view = viewFrom(res);
    expect(view.kind).toBe("journalists");
    expect(view.items[0].imageUrl).toBe("https://cdn.example.com/jane.jpg");
    expect(view.items[0].imageShape).toBe("avatar");
  });

  test("search_sources resolves logoSquare -> logoFavIcon -> logoLarge", async () => {
    const mock = {
      searchSources: async () => ({
        numResults: 1,
        results: [
          {
            id: "s1",
            name: "Example News",
            domain: "example.com",
            logoFavIcon: { url: "https://cdn.example.com/favicon.png" },
          },
        ],
      }),
    } as unknown as Perigon;

    const res = await searchSources(mock)({ page: 0, size: 10 });
    expect(textFrom(res)).toContain("Logo URL: https://cdn.example.com/favicon.png");
    const view = viewFrom(res);
    expect(view.kind).toBe("sources");
    expect(view.items[0].imageUrl).toBe("https://cdn.example.com/favicon.png");
    expect(view.items[0].imageShape).toBe("logo");
  });

  test("search_news_articles and search_news_stories omit Image URL: N/A and emit structuredContent", async () => {
    const mock = {
      searchArticlesFull: async () => ({
        numResults: 1,
        articles: [
          {
            articleId: "a1",
            title: "Breaking News",
            url: "https://example.com/story",
            imageUrl: null,
            source: { domain: "example.com" },
          },
        ],
      }),
      searchStoriesFull: async () => ({
        numResults: 1,
        results: [
          {
            id: "st1",
            name: "Big Story",
            summary: "Summary text",
            imageUrl: "https://cdn.example.com/story.jpg",
          },
        ],
      }),
    } as unknown as Perigon;

    const artRes = await searchNewsArticles(mock)({
      page: 0,
      size: 10,
      summarize: true,
      showReprints: false,
      locationType: "auto",
    });
    expect(textFrom(artRes)).not.toContain("Image URL: N/A");
    expect(viewFrom(artRes).kind).toBe("articles");

    const storyRes = await searchNewsStories(mock)({ page: 0, size: 10 });
    expect(textFrom(storyRes)).toContain("Image URL: https://cdn.example.com/story.jpg");
    expect(viewFrom(storyRes).kind).toBe("stories");
    expect(viewFrom(storyRes).items[0].imageUrl).toBe("https://cdn.example.com/story.jpg");
  });

  test("leaderboard tools (top_entities, top_people, top_companies) surface entity media", async () => {
    const mock = {
      getTopEntities: async () => ({
        totalArticles: 100,
        people: [{ key: "Q1", count: 50 }],
        topPeople: [
          { wikidataId: "Q1", name: "Ada", image: { url: "https://cdn.example.com/ada.jpg" } },
        ],
      }),
      getTopPeople: async () => ({
        total: 1,
        data: [
          {
            wikidataId: "Q1",
            spikeScore: 4.2,
            currentMentions: 40,
            baselineMentions: 5,
            currentRatePerDay: 13.3,
            baselineRatePerDay: 1.5,
            person: {
              wikidataId: "Q1",
              name: "Ada",
              image: { url: "https://cdn.example.com/ada.jpg" },
            },
          },
        ],
      }),
      getTopCompanies: async () => ({
        total: 1,
        data: [
          {
            wikidataId: "c1",
            spikeScore: 3.1,
            currentMentions: 25,
            baselineMentions: 4,
            currentRatePerDay: 8.3,
            baselineRatePerDay: 1.2,
            company: {
              id: "c1",
              name: "Acme",
              logo: "https://cdn.example.com/acme.png",
            },
          },
        ],
      }),
    } as unknown as Perigon;

    const entRes = await getTopEntities(mock)({ entity: ["people"], size: 10 });
    expect(textFrom(entRes)).toContain('image_url="https://cdn.example.com/ada.jpg"');
    expect(viewFrom(entRes).items[0].imageUrl).toBe("https://cdn.example.com/ada.jpg");

    const pplRes = await getTopPeople(mock)({ normalizeByDay: true, size: 10 });
    expect(viewFrom(pplRes).items[0].imageUrl).toBe("https://cdn.example.com/ada.jpg");

    const cmpRes = await getTopCompanies(mock)({ normalizeByDay: true, size: 10 });
    expect(textFrom(cmpRes)).toContain('logo_url="https://cdn.example.com/acme.png"');
    expect(viewFrom(cmpRes).items[0].imageUrl).toBe("https://cdn.example.com/acme.png");
  });
});

describe("social tools emit avatars, thumbnails, and post media", () => {
  test("X posts include author avatar and post photos", async () => {
    const mock = {
      searchXPosts: async () => ({
        results: [
          {
            id: "x1",
            url: "https://x.com/user/status/1",
            text: "Hello world",
            author: {
              screenName: "alice",
              avatarUrl: "https://pbs.twimg.com/avatar.jpg",
            },
            photoUrls: ["https://pbs.twimg.com/media/photo1.jpg"],
          },
        ],
      }),
    } as unknown as Perigon;

    const res = await searchXPosts(mock)({ query: "hello", searchType: "LATEST" });
    const item = viewFrom(res).items[0];
    expect(item.imageUrl).toBe("https://pbs.twimg.com/media/photo1.jpg");
    expect(item.avatarUrl).toBe("https://pbs.twimg.com/avatar.jpg");
    expect(item.mediaUrls).toEqual(["https://pbs.twimg.com/media/photo1.jpg"]);
    expect(item.imageShape).toBe("landscape");
  });

  test("Reddit posts drop non-URL placeholder thumbnails like 'self'", async () => {
    const mock = {
      searchRedditPosts: async () => ({
        results: [
          { id: "r1", title: "Self post", thumbnail: "self" },
          {
            id: "r2",
            title: "Photo post",
            thumbnail: "https://b.thumbs.redditmedia.com/pic.jpg",
          },
        ],
      }),
    } as unknown as Perigon;

    const res = await searchRedditPosts(mock)({ query: "test" });
    const view = viewFrom(res);
    expect(view.items[0].imageUrl).toBeUndefined();
    expect(view.items[1].imageUrl).toBe("https://b.thumbs.redditmedia.com/pic.jpg");
  });

  test("LinkedIn, Instagram, Podcast, and YouTube tools emit media URLs", async () => {
    const mock = {
      searchLinkedInPosts: async () => ({
        results: [
          {
            urn: "urn:li:1",
            text: "Announcement",
            author: {
              fullName: "Bob Smith",
              profilePictureUrl: "https://media.licdn.com/bob.jpg",
            },
          },
        ],
      }),
      searchInstagramPosts: async () => ({
        results: [
          {
            id: "ig1",
            platformId: "ig1",
            url: "https://instagram.com/p/1",
            profileHandle: "creator",
            thumbnailUrl: "https://cdn.instagram.com/thumb.jpg",
          },
        ],
      }),
      searchPodcastEpisodes: async () => ({
        results: [
          {
            id: "pod1",
            title: "Ep 1",
            imageUrl: "https://cdn.podcast.com/cover.jpg",
          },
        ],
      }),
      searchYoutubeVideos: async () => ({
        results: [
          {
            id: "yt1",
            url: "https://youtube.com/watch?v=1",
            title: "Demo Video",
            thumbnailUrl: "https://i.ytimg.com/vi/1/hqdefault.jpg",
          },
        ],
      }),
    } as unknown as Perigon;

    const li = await searchLinkedInPosts(mock)({ query: "launch" });
    expect(viewFrom(li).items[0].avatarUrl).toBe("https://media.licdn.com/bob.jpg");

    const ig = await searchInstagramPosts(mock)({ keywords: ["coffee"], matchMode: "ALL_WORDS" });
    expect(viewFrom(ig).items[0].imageUrl).toBe("https://cdn.instagram.com/thumb.jpg");

    const pod = await searchPodcastEpisodes(mock)({ query: "ai" });
    expect(viewFrom(pod).items[0].imageUrl).toBe("https://cdn.podcast.com/cover.jpg");
    expect(viewFrom(pod).items[0].imageShape).toBe("logo");

    const yt = await searchYoutubeVideos(mock)({ query: "demo" });
    expect(viewFrom(yt).items[0].imageUrl).toBe("https://i.ytimg.com/vi/1/hqdefault.jpg");
  });
});

describe("end-to-end MCP wire protocol (McpServer <-> Client)", () => {
  test("listTools, readResource, and callTool preserve _meta, CSP, and structuredContent over JSON-RPC", async () => {
    const server = new McpServer({ name: "perigon-test", version: "1.0.0" });
    const mockPerigon = {
      searchCompanies: async () => ({
        numResults: 1,
        results: [
          {
            id: "c-wire",
            name: "Perigon",
            domains: ["perigon.io"],
            logo: "https://cdn.perigon.io/logo.png",
            industry: "Media Intelligence",
          },
        ],
      }),
    } as unknown as Perigon;

    server.registerResource(
      "perigon-results-viewer",
      RESULTS_RESOURCE_URI,
      { mimeType: RESULTS_VIEWER_MIME_TYPE },
      () => ({
        contents: [
          {
            uri: RESULTS_RESOURCE_URI,
            mimeType: RESULTS_VIEWER_MIME_TYPE,
            text: RESULTS_VIEWER_HTML,
            _meta: RESULTS_RESOURCE_CONTENT_META,
          },
        ],
      }),
    );

    server.registerTool(
      companiesTool.name,
      buildNewsToolRegisterConfig(companiesTool, companiesTool.description),
      companiesTool.createHandler(mockPerigon),
    );

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-host", version: "1.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const { tools } = await client.listTools();
      const companyTool = tools.find((t) => t.name === "search_companies");
      expect(companyTool?._meta).toEqual(RESULTS_TOOL_META);

      const { resources } = await client.listResources();
      expect(resources.some((r) => r.uri === RESULTS_RESOURCE_URI)).toBe(true);

      const read = await client.readResource({ uri: RESULTS_RESOURCE_URI });
      const content = read.contents[0] as {
        uri: string;
        mimeType?: string;
        text?: string;
        _meta?: Record<string, unknown>;
      };
      expect(content.mimeType).toBe(RESULTS_VIEWER_MIME_TYPE);
      expect(content._meta).toEqual(RESULTS_RESOURCE_CONTENT_META);
      expect(content.text).toContain("perigon-results-viewer");

      const called = await client.callTool({
        name: "search_companies",
        arguments: { query: "Perigon" },
      });
      const sc = called.structuredContent as { view?: ResultsViewPayload } | undefined;
      expect(sc?.view?.kind).toBe("companies");
      expect(sc?.view?.items[0].imageUrl).toBe("https://cdn.perigon.io/logo.png");
      expect(sc?.view?.items[0].imageShape).toBe("logo");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
