import { describe, expect, spyOn, test } from "bun:test";
import { HttpError } from "../../../../worker/types/types";
import {
  newsArticlesArgs,
  searchNewsArticles,
} from "../../../../worker/mcp/tools/search/news-articles";
import {
  articlesFixture,
  emptyArticlesFixture,
} from "../../../helpers/fixtures";
import {
  createMockPerigon,
  firstCallArgs,
  firstRequestOf,
  requestsOf,
} from "../../../helpers/mock-perigon";

function getText(result: any): string {
  return result.content[0].text as string;
}

describe("searchNewsArticles", () => {
  test("forwards mapped params and renders article output", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    const handler = searchNewsArticles(perigon);

    const args = newsArticlesArgs.parse({
      query: "AI healthcare",
      cities: ["Austin"],
      states: ["tx"],
      countries: ["US"],
      articleIds: ["a1"],
      journalistIds: ["j1"],
      newsStoryIds: ["c1"],
      sources: ["nyt.com"],
    });

    const result = await handler(args);

    expect(perigon.searchArticlesFull).toHaveBeenCalledTimes(1);
    const call = firstCallArgs<any>(perigon.searchArticlesFull);
    // Query is AND-joined by createSearchField
    expect(call.q).toBe("AI AND healthcare");
    // Arg → SDK param renames
    expect(call.city).toEqual(["Austin"]);
    expect(call.state).toEqual(["TX"]); // uppercased by zod transform
    expect(call.country).toEqual(["us"]); // lowercased by zod transform
    expect(call.articleId).toEqual(["a1"]);
    expect(call.journalistId).toEqual(["j1"]);
    expect(call.clusterId).toEqual(["c1"]);
    expect(call.source).toEqual(["nyt.com"]);
    expect(call.showNumResults).toBe(true);

    const text = getText(result);
    expect(text).toContain("Got 2 articles");
    expect(text).toContain('<article id="a1"');
    expect(text).toContain('<article id="a2"');
    // Default summarize=true → uses summary, not content
    expect(text).toContain("Content: Summary 1");
    expect(text).not.toContain("Full content 1");
  });

  test("summarize:false renders article.content instead of summary", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    const handler = searchNewsArticles(perigon);
    const args = newsArticlesArgs.parse({ summarize: false });
    const result = await handler(args);
    expect(getText(result)).toContain("Content: Full content 1");
  });

  test("applies the default country only without a geographic filter, and says so", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    const handler = searchNewsArticles(perigon);
    const outputs = [
      await handler(newsArticlesArgs.parse({ query: "election" })),
      await handler(newsArticlesArgs.parse({ location: "Paris" })),
      await handler(newsArticlesArgs.parse({ cities: ["London"] })),
      await handler(newsArticlesArgs.parse({ countries: ["FR"] })),
      await handler(newsArticlesArgs.parse({ countries: [] })),
      await handler(newsArticlesArgs.parse({ lat: 51.5, lon: -0.12, maxDistance: 50 })),
      await handler(newsArticlesArgs.parse({ lat: 0, lon: 0 })),
    ].map(getText);

    const calls = requestsOf(perigon, "searchArticlesFull");
    expect(calls.map((call) => call.country)).toEqual([
      undefined,
      undefined,
      undefined,
      ["fr"],
      undefined,
      undefined,
      undefined,
    ]);
    expect(calls[1].city).toEqual(["Paris"]);
    for (const output of outputs) {
      expect(output).not.toContain("<note>");
    }
  });

  test("returns noResults when numResults === 0", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => emptyArticlesFixture,
    });
    const handler = searchNewsArticles(perigon);
    const args = newsArticlesArgs.parse({});
    const result = await handler(args);
    expect(getText(result)).toBe("No results found");
  });

  test("location triggers applyLocationFilter and sets q when no query", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    const handler = searchNewsArticles(perigon);
    const args = newsArticlesArgs.parse({ location: "Austin", locationType: "city" });
    await handler(args);
    const call = firstCallArgs<any>(perigon.searchArticlesFull);
    expect(call.city).toEqual(["Austin"]);
    expect(call.q).toBe("Austin");
  });

  test("country names in location resolve to codes", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    await searchNewsArticles(perigon)(
      newsArticlesArgs.parse({ location: "Germany", locationType: "country" })
    );
    expect(firstRequestOf(perigon, "searchArticlesFull").country).toEqual([
      "de",
    ]);
  });

  test("explicit query is preserved when location is also provided", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    const handler = searchNewsArticles(perigon);
    const args = newsArticlesArgs.parse({
      query: "election",
      location: "tx",
      locationType: "auto",
    });
    await handler(args);
    const call = firstCallArgs<any>(perigon.searchArticlesFull);
    expect(call.q).toBe("election");
    expect(call.state).toEqual(["TX"]);
  });

  test("error path returns toolResult starting with 'Error:'", async () => {
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    const perigon = createMockPerigon({
      searchArticlesFull: async () => {
        throw new HttpError(500, '{"message":"upstream failure"}');
      },
    });
    const handler = searchNewsArticles(perigon);
    const args = newsArticlesArgs.parse({});
    const result = await handler(args);
    const text = getText(result);
    expect(text.startsWith("Error: Failed to search news articles:")).toBe(true);
    expect(text).toContain("upstream failure");
    errorSpy.mockRestore();
  });

  test("from/to dates are forwarded as Date objects", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    const handler = searchNewsArticles(perigon);
    const args = newsArticlesArgs.parse({
      from: "2024-01-01",
      to: "2024-02-01",
    });
    await handler(args);
    const call = firstCallArgs<any>(perigon.searchArticlesFull);
    expect(call.from).toBeInstanceOf(Date);
    expect(call.to).toBeInstanceOf(Date);
  });

  test("rejects sentiment scores outside [0, 1]", () => {
    expect(() =>
      newsArticlesArgs.parse({ positiveSentimentFrom: 1.5 })
    ).toThrow();
    expect(() =>
      newsArticlesArgs.parse({ negativeSentimentTo: -0.1 })
    ).toThrow();
  });

  test("forwards minWordCount, maxWordCount, bylineQ, and truncateContent", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    const handler = searchNewsArticles(perigon);

    const args = newsArticlesArgs.parse({
      minWordCount: 400,
      maxWordCount: 2500,
      bylineQ: "Jane Doe",
      truncateContent: 500,
      summarize: false,
    });

    await handler(args);

    const call = firstCallArgs<any>(perigon.searchArticlesFull);
    expect(call.minWordCount).toBe(400);
    expect(call.maxWordCount).toBe(2500);
    expect(call.bylineQ).toBe("Jane AND Doe");
    expect(call.truncateContent).toBe(500);
  });

  test("preserves Boolean syntax in bylineQ and rejects invalid word-count/truncation values", () => {
    expect(
      newsArticlesArgs.parse({ bylineQ: '"Jane Doe" OR "John Smith"' }).bylineQ,
    ).toBe('"Jane Doe" OR "John Smith"');

    expect(() => newsArticlesArgs.parse({ minWordCount: -1 })).toThrow();
    expect(() => newsArticlesArgs.parse({ minWordCount: 12.5 })).toThrow();
    expect(() => newsArticlesArgs.parse({ maxWordCount: -5 })).toThrow();
    expect(() => newsArticlesArgs.parse({ maxWordCount: 1.2 })).toThrow();
    expect(() => newsArticlesArgs.parse({ truncateContent: -1 })).toThrow();
    expect(() => newsArticlesArgs.parse({ truncateContent: 10.5 })).toThrow();
  });

  test("forwards highlight params and renders Highlights when returned", async () => {
    const perigon = createMockPerigon({
      searchArticlesFull: async () => ({
        ...articlesFixture,
        articles: [
          {
            ...articlesFixture.articles[0],
            highlights: {
              title: ["<em>Solar</em> breakthrough announced"],
              content: ["<em>renewable</em> energy grid", "<em>solar</em> storage"],
            },
          },
          articlesFixture.articles[1],
        ],
      }),
    });
    const handler = searchNewsArticles(perigon);

    const args = newsArticlesArgs.parse({
      query: "climate change",
      showHighlighting: true,
      highlightFragmentSize: 150,
      highlightNumFragments: 3,
      highlightPreTag: "<mark>",
      highlightPostTag: "</mark>",
      highlightQ: "renewable OR solar",
    });

    const result = await handler(args);

    const call = firstCallArgs<any>(perigon.searchArticlesFull);
    expect(call.showHighlighting).toBe(true);
    expect(call.highlightFragmentSize).toBe(150);
    expect(call.highlightNumFragments).toBe(3);
    expect(call.highlightPreTag).toBe("<mark>");
    expect(call.highlightPostTag).toBe("</mark>");
    expect(call.highlightQ).toBe("renewable OR solar");

    const text = getText(result);
    expect(text).toContain("Highlights:\n  title: <em>Solar</em> breakthrough announced");
    expect(text).toContain("  content: <em>renewable</em> energy grid ... <em>solar</em> storage");
  });

  test("validates highlight numeric bounds and omits Highlights when absent", async () => {
    expect(newsArticlesArgs.parse({ highlightQ: "solar wind" }).highlightQ).toBe(
      "solar AND wind",
    );
    expect(() => newsArticlesArgs.parse({ highlightFragmentSize: 0 })).toThrow();
    expect(() => newsArticlesArgs.parse({ highlightFragmentSize: 10.5 })).toThrow();
    expect(() => newsArticlesArgs.parse({ highlightNumFragments: -1 })).toThrow();
    expect(() => newsArticlesArgs.parse({ highlightNumFragments: 1.5 })).toThrow();

    const perigon = createMockPerigon({
      searchArticlesFull: async () => articlesFixture,
    });
    const result = await searchNewsArticles(perigon)(newsArticlesArgs.parse({}));
    expect(getText(result)).not.toContain("Highlights:");
  });
});
