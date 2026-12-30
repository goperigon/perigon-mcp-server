import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import { ToolCallback, ToolDefinition } from "../types";
import { canUseWriteTools } from "../write-tools";
import { toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import { deriveCapabilities } from "../../capabilities";

export const apiAccessArgs = z.object({});

/**
 * Reports this API key's scopes, organization, usage quota, pagination
 * limits, and the entitlement behavior derived from those scopes (stripped
 * response fields, blocked filter params, date-window clamps). Calling
 * `getLimits()` does not count against the account's quota.
 */
export function getApiAccess(
  perigon: Perigon,
): ToolCallback<typeof apiAccessArgs> {
  return async (): Promise<CallToolResult> => {
    try {
      const [introspection, limitsResult] = await Promise.all([
        perigon.introspection(),
        perigon.getLimits(),
      ]);
      const limits = limitsResult.data;
      const report = deriveCapabilities(introspection.scopes);

      let output = `<api_access organization_id="${introspection.organizationId}" organization_name="${limits.organizationName}">\n`;
      output += `Scopes: ${introspection.scopes.join(", ") || "none"}\n`;
      if (introspection.role) {
        output += `Can change monitors, watchlists and source groups: ${canUseWriteTools(introspection.role) ? "yes" : "no — needs an OAuth sign-in or an API key with write access"}\n`;
      }
      const credits = limits.credits;
      if (credits) {
        output += `Credits Remaining: ${credits.remaining}${credits.exhausted ? " (exhausted — requests are blocked until credits reset or the plan is upgraded)" : ""}\n`;
        output += `Credits Used This Period: ${credits.periodUsed} (monthly allowance ${credits.allowanceUsed} / ${credits.allowance}, free credits left ${credits.grantBalance})\n`;
        if (credits.resetAt) output += `Credits Reset At: ${credits.resetAt} (utc)\n`;
        if (credits.projectedRunOutAt)
          output += `Credits Projected To Run Out At: ${credits.projectedRunOutAt} (utc)\n`;
        const rates = Object.entries(credits.rates ?? {});
        if (rates.length > 0) {
          output += `Credits Per Request: ${rates.map(([key, value]) => `${key}=${value}`).join(", ")} (cost keys are {channel}/{endpoint}; this server uses the mcp channel, * matches any channel)\n`;
        }
      } else {
        output += `Requests Used: ${limits.requestsUsed}${limits.requestLimit != null ? ` / ${limits.requestLimit}` : " (no limit)"}\n`;
      }
      output += `Max Page Size: ${limits.maxPageSize}\n`;
      output += `Pagination Limit: ${limits.paginationLimit}\n`;
      output += `Article Content Truncation: ${limits.articleContentTruncation ?? "none"}\n`;
      if (limits.resetAt) output += `Quota Resets At: ${limits.resetAt} (utc)\n`;
      if (limits.subscriptionCancelAt)
        output += `Subscription Cancels At: ${limits.subscriptionCancelAt} (utc)\n`;
      const socialSources = introspection.socialSources ?? [];
      output += `Social Sources: ${socialSources.join(", ") || "none"}\n`;
      if (!credits) {
        if (limits.social?.sharedQuota) {
          output += `Social Requests: counted against the news request quota above\n`;
        } else if (limits.social) {
          output += `Social Requests Used: ${limits.social.requestsUsed}${limits.social.requestLimit != null ? ` / ${limits.social.requestLimit}` : " (no limit)"} (separate from the news quota)\n`;
        }
      }

      output += `\n<capabilities>\n`;
      output += `Article fields always null for this key: ${report.strippedArticleFields.join(", ") || "none"}\n`;
      output += `Filter params that will 403 for this key: ${report.blockedFilterParams.join(", ") || "none"}\n`;
      output += `Journalist email visible: ${report.hasJournalistEmail}\n`;
      output += `Pagination (page > 0) allowed — journalists: ${report.paginationAllowed.journalists}, sources: ${report.paginationAllowed.sources}, people: ${report.paginationAllowed.people}, companies: ${report.paginationAllowed.companies}, wikipedia: ${report.paginationAllowed.wikipedia}\n`;
      if (report.dateWindowLimits.historicalFloor) {
        output += `Historical floor for 'from' (no HISTORICAL_NEWS): ${report.dateWindowLimits.historicalFloor.toISOString()}\n`;
      }
      if (report.dateWindowLimits.realTimeCeiling) {
        output += `Real-time ceiling for 'to' (no REAL_TIME_NEWS): ${report.dateWindowLimits.realTimeCeiling.toISOString()}\n`;
      }
      output += `</capabilities>\n`;
      output += `</api_access>`;

      return toolResult(output);
    } catch (error) {
      console.error("Error fetching API access:", error);
      return toolResult(
        `Error: Failed to fetch API access: ${await createErrorMessage(error)}`,
      );
    }
  };
}

export const apiAccessTool = {
  name: "get_api_access",
  title: "Get API access and entitlements",
  description:
    "Report this key's scopes, organization, quota, pagination limits, and what they imply: article fields that come back null, filters that 403, and silent date-window clamps. Call once per session, or when a field is unexpectedly null, a 403 occurs, or dates seem missing — these may reflect the plan, not absent data. Free; does not use quota.",
  parameters: apiAccessArgs,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  createHandler: (perigon: Perigon) => getApiAccess(perigon),
} satisfies ToolDefinition<typeof apiAccessArgs>;
