import type { SortBy } from "@goperigon/perigon-ts";
import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import { ToolCallback, ToolDefinition } from "../types";
import {
  paginationArgs,
  locationArgs,
  resolveCountries,
} from "../schemas/base";
import { createSearchField } from "../schemas/search";
import {
  toolResult,
  createPaginationHeader,
  withDefaultCountryNote,
  describeDefaultCountry,
} from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import { RESULTS_TOOL_META } from "../../apps/results-viewer-html";
import {
  formatCompactNumber,
  googleFaviconUrl,
  optionalMediaLine,
  resultsViewContent,
  sanitizeImageUrl,
  type ResultsViewItem,
} from "../utils/results-view";

/**
 * Schema for sources search arguments
 */
export const sourcesArgs = z.object({
  ...paginationArgs.shape,
  ...locationArgs.shape,
  domains: z
    .array(z.string())
    .optional()
    .describe(
      "Publisher domains or subdomains; wildcards * ? (e.g. *.cnn.com).",
    ),
  name: createSearchField("source name or alternative names"),
  sourceGroup: z
    .string()
    .optional()
    .describe(
      "Publisher bundle (e.g. top100, top25tech, aviationTradePublications).",
    ),
  paywall: z
    .boolean()
    .optional()
    .describe("true = paywalled, false = free."),
  sortBy: z
    .enum(["relevance", "globalRank", "monthlyVisits", "avgMonthlyPosts"])
    .default("relevance")
    .optional()
    .describe(
      "globalRank = traffic rank.",
    ),
  minMonthlyVisits: z
    .number()
    .int()
    .optional()
    .describe("Minimum monthly visitors."),
  maxMonthlyVisits: z
    .number()
    .int()
    .optional()
    .describe("Maximum monthly visitors."),
  minMonthlyPosts: z
    .number()
    .int()
    .optional()
    .describe("Minimum articles published per month."),
  maxMonthlyPosts: z
    .number()
    .int()
    .optional()
    .describe("Maximum articles published per month."),
});

/**
 * Search for news publications and media outlets
 *
 * This tool helps you discover news publications and media outlets by various criteria:
 * - Name and domain search with wildcard support
 * - Geographic filtering (countries, states, cities)
 * - Audience size filtering (monthly visits)
 * - Publishing activity filtering (monthly posts)
 * - Domain-based filtering with pattern matching
 *
 * Returns detailed source information including:
 * - Domain and website information
 * - Monthly visit statistics
 * - Top topics covered by the source
 * - Geographic focus areas
 * - Publishing frequency metrics
 *
 * @param perigon - The Perigon API client instance
 * @returns Tool callback function for MCP
 */
export function searchSources(
  perigon: Perigon,
): ToolCallback<typeof sourcesArgs> {
  return async ({
    page,
    size,
    cities,
    states,
    countries,
    maxMonthlyPosts,
    minMonthlyPosts,
    maxMonthlyVisits,
    minMonthlyVisits,
    name,
    domains,
    sourceGroup,
    paywall,
    sortBy,
  }: z.infer<typeof sourcesArgs>): Promise<CallToolResult> => {
    try {
      const { country, defaultCountryApplied } = resolveCountries(
        countries,
        cities,
        states,
      );
      const result = await perigon.searchSources({
        name,
        domain: domains,
        sourceGroup,
        paywall,
        // The SDK's `SortBy` type is the generic enum (createdAt/updatedAt/
        // relevance/count/totalCount); the real endpoint accepts a distinct
        // set (relevance/globalRank/monthlyVisits/avgMonthlyPosts), which is
        // documented in the SDK's own JSDoc for this field but not its type.
        sortBy: sortBy as SortBy | undefined,
        page,
        size,
        sourceCountry: country,
        sourceState: states,
        sourceCity: cities,
        showNumResults: true,
        minMonthlyPosts,
        maxMonthlyPosts,
        maxMonthlyVisits,
        minMonthlyVisits,
      });

      if (result.numResults === 0) {
        return toolResult(
          withDefaultCountryNote("No results found", defaultCountryApplied),
        );
      }

      const sources = result.results.map((source) => {
        const logoUrl =
          sanitizeImageUrl(source.logoSquare?.url) ??
          sanitizeImageUrl(source.logoFavIcon?.url) ??
          sanitizeImageUrl(source.logoLarge?.url);
        const logoLine = optionalMediaLine("Logo URL", logoUrl);
        return `<source name="${source.name}">
Domain: ${source.domain}
Description: ${source.description ?? "N/A"}
Monthly Visits: ${source.monthlyVisits ?? "N/A"}
Global Rank: ${source.globalRank ?? "N/A"}
Avg Monthly Posts: ${source.avgMonthlyPosts ?? "N/A"}
Paywall: ${source.paywall ?? "N/A"}
Alt Names: ${source.altNames?.join(", ") || "N/A"}
Location: ${
          source.location
            ? [source.location.city, source.location.state, source.location.country]
                .filter(Boolean)
                .join(", ")
            : "N/A"
        }
Top Topics: ${source.topTopics?.map((topic) => topic.name).join(", ") || "N/A"}${logoLine ? `\n${logoLine}` : ""}
</source>`;
      });

      const viewItems: ResultsViewItem[] = result.results.map((source) => {
        const logoUrl =
          sanitizeImageUrl(source.logoSquare?.url) ??
          sanitizeImageUrl(source.logoFavIcon?.url) ??
          sanitizeImageUrl(source.logoLarge?.url) ??
          googleFaviconUrl(source.domain);
        const locationStr = source.location
          ? [source.location.city, source.location.state, source.location.country]
              .filter(Boolean)
              .join(", ")
          : undefined;
        return {
          id: source.id ?? source.domain ?? undefined,
          title: source.name ?? source.domain ?? "Unknown source",
          subtitle: [source.domain, locationStr].filter(Boolean).join(" · ") || undefined,
          description: source.description ?? undefined,
          url: source.domain ? `https://${source.domain}` : undefined,
          imageUrl: logoUrl,
          imageShape: "logo",
          badge: source.paywall ? "Paywall" : undefined,
          metrics: [
            ...(source.monthlyVisits != null
              ? [{ label: "visits/mo", value: formatCompactNumber(source.monthlyVisits) }]
              : []),
            ...(source.avgMonthlyPosts != null
              ? [{ label: "posts/mo", value: formatCompactNumber(source.avgMonthlyPosts) }]
              : []),
          ],
          tags: source.topTopics
            ?.map((topic) => topic.name)
            .filter((name): name is string => Boolean(name))
            .slice(0, 4),
        };
      });

      let output = createPaginationHeader(
        result.numResults,
        page,
        size,
        "sources",
      );
      output += "\n<sources>\n";
      output += sources.join("\n\n");
      output += "\n</sources>";

      return toolResult(
        withDefaultCountryNote(output, defaultCountryApplied),
        resultsViewContent({
          kind: "sources",
          title: "News Sources",
          total: result.numResults,
          page,
          size,
          items: viewItems,
        }),
      );
    } catch (error) {
      console.error("Error searching sources:", error);
      return toolResult(
        `Error: Failed to search sources: ${await createErrorMessage(error)}`,
      );
    }
  };
}

/**
 * Tool definition for sources search
 */
export const sourcesTool = {
  name: "search_sources",
  title: "Sources",
  description:
    "Search 200k+ news publishers by name, domain, location, audience size, publishing volume, bundle, or paywall. Returns domain, monthly visits, top topics, and publishing frequency." +
    " " +
    describeDefaultCountry(["countries", "cities", "states"]),
  parameters: sourcesArgs,
  annotations: {
    readOnlyHint: true,
    openWorldHint: true,
    destructiveHint: false,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => searchSources(perigon),
} satisfies ToolDefinition<typeof sourcesArgs>;
