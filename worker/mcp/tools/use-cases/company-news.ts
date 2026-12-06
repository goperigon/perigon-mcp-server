import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import { CONSTANTS, ToolCallback, ToolDefinition } from "../types";
import {
  toolResult,
  withDefaultCountryNote,
  SINGLE_COUNTRY_HINT,
  describeDefaultCountry,
} from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import { RESULTS_TOOL_META } from "../../apps/results-viewer-html";
import {
  optionalMediaLine,
  resultsViewContent,
  sanitizeImageUrl,
  type ResultsViewItem,
} from "../utils/results-view";

/**
 * Schema for company news search arguments
 */
export const companyNewsArgs = z.object({
  companyName: z
    .string()
    .min(1)
    .describe("Company name."),
  days: z
    .number()
    .int()
    .min(1)
    .max(365)
    .default(7)
    .describe("Days back to search."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(10)
    .describe("Maximum articles to return."),
  country: z
    .string()
    .length(2)
    .optional()
    .describe("2-letter country code (e.g. us, gb, de). Omit to search worldwide."),
});

/**
 * Get recent news about a specific company
 *
 * This tool simplifies finding recent news about any company by:
 * 1. First searching for the company to get accurate information
 * 2. Then searching for recent news articles mentioning that company
 * 3. Automatically filtering by recency using today's date
 *
 * Perfect for:
 * - Getting latest company updates and announcements
 * - Tracking company performance and market news
 * - Monitoring corporate developments and changes
 * - Research on specific businesses and their recent activities
 *
 * @param perigon - The Perigon API client instance
 * @returns Tool callback function for MCP
 */
export function getCompanyNews(
  perigon: Perigon,
): ToolCallback<typeof companyNewsArgs> {
  return async ({
    companyName,
    days,
    limit,
    country,
  }: z.infer<typeof companyNewsArgs>): Promise<CallToolResult> => {
    try {
      // Calculate the date range for recent news
      const today = new Date();
      const fromDate = new Date(today);
      fromDate.setDate(today.getDate() - days);

      const todayStr = today.toISOString().split("T")[0];

      // First, try to find the company to get more context
      let companyInfo = "";
      try {
        const companyResult = await perigon.searchCompanies({
          q: companyName,
          size: 1,
        });

        if (companyResult.numResults > 0) {
          const company = companyResult.results[0];
          const logoLine = optionalMediaLine(
            "Logo URL",
            company.logo ?? company.favicon,
          );
          companyInfo = `\n<company-context>
Company: ${company.name}
Industry: ${company.industry || "N/A"}
CEO: ${company.ceo || "N/A"}
Description: ${company.description || "N/A"}${logoLine ? `\n${logoLine}` : ""}
</company-context>\n`;
        }
      } catch (error) {
        // Continue even if company search fails
        console.warn(
          "Company search failed, continuing with news search:",
          error,
        );
      }

      // Search for recent news about the company
      const newsResult = await perigon.searchArticles({
        q: companyName,
        from: fromDate,
        to: today,
        ...(country ? { country: [country.toLowerCase()] } : {}),
        size: limit,
        sortBy: "date",
        showNumResults: true,
        showReprints: false,
      });

      if (newsResult.numResults === 0) {
        return toolResult(
          `No recent news found for "${companyName}" in the last ${days} days.${companyInfo}`,
        );
      }

      const articles = newsResult.articles.map((article) => {
        const journalistIds =
          article.journalists?.map((journalist) => journalist.id).join(", ") ??
          "";
        const imageLine = optionalMediaLine("Image URL", article.imageUrl);

        return `<article id="${article.articleId}" title="${article.title}">
URL: ${article.url}
Content: ${article.summary || article.content}
Pub Date: ${article.pubDate} (UTC)
Source: ${article.source?.domain}${imageLine ? `\n${imageLine}` : ""}
Story Id: ${article.clusterId}
Journalist Ids: ${journalistIds}
</article>`;
      });

      const viewItems: ResultsViewItem[] = newsResult.articles.map((article) => ({
        id: article.articleId ?? undefined,
        title: article.title ?? "Untitled article",
        subtitle: article.source?.domain ?? undefined,
        description: article.summary ?? article.description ?? undefined,
        url: article.url ?? undefined,
        imageUrl: sanitizeImageUrl(article.imageUrl),
        imageShape: "landscape",
        date: article.pubDate ?? undefined,
      }));

      let output = `Recent news for "${companyName}" (last ${days} days, as of ${todayStr}):`;
      output += companyInfo;
      output += `\nFound ${newsResult.numResults} articles:\n`;
      output += "\n<articles>\n";
      output += articles.join("\n\n");
      output += "\n</articles>";

      return toolResult(
        output,
        resultsViewContent({
          kind: "articles",
          title: `News: ${companyName}`,
          total: newsResult.numResults,
          items: viewItems,
        }),
      );
    } catch (error) {
      console.error("Error getting company news:", error);
      return toolResult(
        `Error: Failed to get news for company "${companyName}": ${await createErrorMessage(error)}`,
      );
    }
  };
}

/**
 * Tool definition for company news
 */
export const companyNewsTool = {
  name: "get_company_news",
  title: "Company news",
  description:
    "Shortcut for 'latest news about [company]': looks up the company, then returns recent articles mentioning it. For advanced filtering, use search_news_articles with companyId, companyDomain, or companySymbol." +
    " " +
    describeDefaultCountry(
      ["country"],
      "for all countries use search_news_articles with countries: []",
    ),
  parameters: companyNewsArgs,
  annotations: {
    readOnlyHint: true,
    openWorldHint: true,
    destructiveHint: false,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => getCompanyNews(perigon),
} satisfies ToolDefinition<typeof companyNewsArgs>;
