import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import { ToolCallback, ToolDefinition } from "../types";
import { toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import { RESULTS_TOOL_META } from "../../apps/results-viewer-html";
import {
  formatCompactNumber,
  googleFaviconUrl,
  optionalMediaLine,
  resultsViewContent,
  sanitizeImageUrl,
} from "../utils/results-view";

export const sourceByIdArgs = z.object({
  id: z.string().describe("Exact source ID or domain returned by search_sources."),
});

export function getSourceById(
  perigon: Perigon,
): ToolCallback<typeof sourceByIdArgs> {
  return async ({
    id,
  }: z.infer<typeof sourceByIdArgs>): Promise<CallToolResult> => {
    try {
      const source = await perigon.getSourceById(id);
      const logoUrl =
        sanitizeImageUrl(source.logoSquare?.url) ??
        sanitizeImageUrl(source.logoFavIcon?.url) ??
        sanitizeImageUrl(source.logoLarge?.url) ??
        googleFaviconUrl(source.domain);
      const logoLine = optionalMediaLine("Logo URL", logoUrl);
      const locationStr = source.location
        ? [source.location.city, source.location.state, source.location.country]
            .filter(Boolean)
            .join(", ")
        : "";
      const output = `<source name="${source.name ?? ""}" domain="${source.domain ?? ""}">
Description: ${source.description ?? "N/A"}
Monthly Visits: ${source.monthlyVisits ?? "N/A"}
Global Rank: ${source.globalRank ?? "N/A"}
Avg Monthly Posts: ${source.avgMonthlyPosts ?? "N/A"}
Paywall: ${source.paywall ?? "N/A"}
Alt Names: ${source.altNames?.join(", ") || "N/A"}
Location: ${locationStr || "N/A"}
Top Topics: ${source.topTopics?.map((t) => t.name).join(", ") || "N/A"}${logoLine ? `\n${logoLine}` : ""}
</source>`;
      return toolResult(
        output,
        resultsViewContent({
          kind: "sources",
          title: source.name ?? source.domain ?? "Source",
          items: [
            {
              id: source.id ?? source.domain ?? undefined,
              title: source.name ?? source.domain ?? "Unknown source",
              subtitle:
                [source.domain, locationStr].filter(Boolean).join(" · ") ||
                undefined,
              description: source.description ?? undefined,
              url: source.domain ? `https://${source.domain}` : undefined,
              imageUrl: logoUrl,
              imageShape: "logo",
              badge: source.paywall ? "Paywall" : undefined,
              metrics: [
                ...(source.monthlyVisits != null
                  ? [
                      {
                        label: "visits/mo",
                        value: formatCompactNumber(source.monthlyVisits),
                      },
                    ]
                  : []),
                ...(source.avgMonthlyPosts != null
                  ? [
                      {
                        label: "posts/mo",
                        value: formatCompactNumber(source.avgMonthlyPosts),
                      },
                    ]
                  : []),
              ],
              tags: source.topTopics
                ?.map((t) => t.name)
                .filter((name): name is string => Boolean(name))
                .slice(0, 4),
            },
          ],
        }),
      );
    } catch (error) {
      console.error("Error fetching source by ID:", error);
      return toolResult(
        `Error: Failed to fetch source by ID: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const sourceByIdTool = {
  name: "get_source_by_id",
  title: "Get source by ID",
  description:
    "Look up one publisher by exact ID or domain for full detail (paywall status, alternative names, location) after search_sources or search_news_articles surfaces it.",
  parameters: sourceByIdArgs,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  _meta: RESULTS_TOOL_META,
  createHandler: (perigon: Perigon) => getSourceById(perigon),
} satisfies ToolDefinition<typeof sourceByIdArgs>;
