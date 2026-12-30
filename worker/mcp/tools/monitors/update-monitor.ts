import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import {
  MonitorDataSchema,
  MonitorUpdateRequest
} from "../../../types/monitors";
import { SocialSource } from "../../../types/types";
import { ToolDefinition } from "../types";
import {
  buildMonitorQuery,
  buildSocialQueries,
  ensureEventTypeField,
  monitorClassificationType,
  monitorDataSchemaArgs,
  monitorEntityGroupArgs,
  monitorInstagramQueryArgs,
  monitorLinkedInQueryArgs,
  monitorNewsletterConfigArgs,
  monitorPodcastQueryArgs,
  monitorQueryArgs,
  monitorRedditQueryArgs,
  monitorSchedulePolicyArgs,
  monitorSocialQueryFieldNames,
  monitorTikTokQueryArgs,
  monitorXQueryArgs,
  monitorYoutubeQueryArgs,
  unavailableSocialQueryFields
} from "../schemas/monitors";
import { toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import { formatMonitorDetail } from "../utils/monitor-formatting";
import {
  SchedulePolicyConversionError,
  toUtcSchedulePolicy
} from "../utils/schedule-timezone";

export const updateMonitorArgs = z.object({
  uuid: z.string().uuid().describe("UUID of the monitor to update."),
  name: z.string().trim().min(1).max(256).optional(),
  classificationType: monitorClassificationType.optional(),
  monitoringObjective: z.string().trim().min(1).max(4096).optional(),
  prompt: z
    .string()
    .max(8192)
    .nullable()
    .optional()
    .describe("Replacement instructions. Pass null to clear them."),
  dataSchema: monitorDataSchemaArgs.optional(),
  newsletterConfig: monitorNewsletterConfigArgs
    .nullable()
    .optional()
    .describe("Replacement citation settings. Pass null to clear them."),
  entityGroups: z
    .array(monitorEntityGroupArgs)
    .optional()
    .describe("Replacement entity groups. Pass an empty array to remove all."),
  query: monitorQueryArgs
    .optional()
    .describe("Complete replacement article query."),
  schedulePolicy: monitorSchedulePolicyArgs
    .nullable()
    .optional()
    .describe(
      "Replacement schedule. Interval hour and minute are wall-clock times in timezoneId. Pass null to clear it."
    ),
  watchlistId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Replacement watchlist ID. Pass null to clear it."),
  contactPointIds: z
    .array(z.string().uuid())
    .optional()
    .describe(
      "Replacement contact point UUIDs. Pass an empty array to remove all."
    )
});

const updateMonitorArgsWithSocial = updateMonitorArgs.extend({
  query: monitorQueryArgs
    .nullable()
    .optional()
    .describe(
      "Complete replacement news and web article query. Pass null to stop monitoring news; the monitor must keep at least one social channel."
    ),
  xQuery: monitorXQueryArgs()
    .nullable()
    .optional()
    .describe(
      "Replacement X query. Pass null to stop monitoring X; omit to keep the current X query."
    ),
  redditQuery: monitorRedditQueryArgs()
    .nullable()
    .optional()
    .describe(
      "Replacement Reddit query. Pass null to stop monitoring Reddit; omit to keep the current Reddit query."
    ),
  linkedInQuery: monitorLinkedInQueryArgs()
    .nullable()
    .optional()
    .describe(
      "Replacement LinkedIn query. Pass null to stop monitoring LinkedIn; omit to keep the current LinkedIn query."
    ),
  instagramQuery: monitorInstagramQueryArgs()
    .nullable()
    .optional()
    .describe(
      "Replacement Instagram query. Pass null to stop monitoring Instagram; omit to keep current."
    ),
  tiktokQuery: monitorTikTokQueryArgs()
    .nullable()
    .optional()
    .describe(
      "Replacement TikTok query. Pass null to stop monitoring TikTok; omit to keep current."
    ),
  podcastQuery: monitorPodcastQueryArgs()
    .nullable()
    .optional()
    .describe(
      "Replacement podcast query. Pass null to stop monitoring podcasts; omit to keep current."
    ),
  youtubeQuery: monitorYoutubeQueryArgs()
    .nullable()
    .optional()
    .describe(
      "Replacement YouTube query. Pass null to stop monitoring YouTube; omit to keep current."
    )
});

/** Adds the social query fields for the organization's social sources. */
export function buildUpdateMonitorArgs(socialSources: readonly SocialSource[]) {
  if (monitorSocialQueryFieldNames(socialSources).length === 0) {
    return updateMonitorArgs;
  }
  return updateMonitorArgsWithSocial.omit(
    unavailableSocialQueryFields(socialSources)
  );
}

type UpdateMonitorInput = z.infer<typeof updateMonitorArgsWithSocial>;

export function updateMonitor(
  perigon: Perigon
): (args: UpdateMonitorInput) => Promise<CallToolResult> {
  return async (args: UpdateMonitorInput): Promise<CallToolResult> => {
    try {
      const {
        uuid,
        query,
        schedulePolicy,
        xQuery,
        redditQuery,
        linkedInQuery,
        instagramQuery,
        tiktokQuery,
        podcastQuery,
        youtubeQuery,
        ...fields
      } = args;
      let utcSchedulePolicy: MonitorUpdateRequest["schedulePolicy"] | undefined;
      if (schedulePolicy !== undefined) {
        if (schedulePolicy === null) {
          utcSchedulePolicy = null;
        } else {
          try {
            utcSchedulePolicy = toUtcSchedulePolicy(schedulePolicy);
          } catch (error) {
            if (error instanceof SchedulePolicyConversionError) {
              return toolResult(error.message);
            }
            throw error;
          }
        }
      }

      let dataSchema: MonitorDataSchema | undefined;
      if (fields.dataSchema) {
        const classificationType =
          fields.classificationType ??
          (await perigon.getMonitor(uuid)).data.classificationType ??
          undefined;
        const ensured = ensureEventTypeField(
          fields.dataSchema,
          classificationType
        );
        if (!ensured.ok) {
          return toolResult(ensured.error);
        }
        dataSchema = ensured.dataSchema;
      }

      const body: MonitorUpdateRequest = {
        ...fields,
        ...(dataSchema ? { dataSchema } : {}),
        ...(query === undefined
          ? {}
          : { query: query === null ? null : buildMonitorQuery(query) }),
        ...buildSocialQueries({
          xQuery,
          redditQuery,
          linkedInQuery,
          instagramQuery,
          tiktokQuery,
          podcastQuery,
          youtubeQuery
        }),
        ...(schedulePolicy === undefined ? {} : { schedulePolicy: utcSchedulePolicy })
      };

      if (Object.keys(body).length === 0) {
        return toolResult(
          "Error: At least one monitor field must be provided to update."
        );
      }

      const result = await perigon.updateMonitor(uuid, body);
      return toolResult(
        `Monitor updated successfully.\n${formatMonitorDetail(result.data)}`
      );
    } catch (error) {
      console.error("Error updating monitor:", error);
      return toolResult(
        `Error: Failed to update monitor: ${await createErrorMessage(error)}`
      );
    }
  };
}

export const updateMonitorTool = {
  name: "update_monitor",
  title: "Update monitor",
  description:
    "Edit an existing Perigon monitor by UUID only at the user's request. Provide at least one change. Omitted fields remain unchanged. Supplied queries, schema, schedule, entity groups, and contact points replace their previous values in full. Changes to an active monitor can affect future processing and notification recipients. Status is unchanged. Needs an OAuth sign-in or an API key with write access.",
  parameters: updateMonitorArgs,
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: true
  },
  createHandler: (perigon: Perigon) => updateMonitor(perigon)
} satisfies ToolDefinition<typeof updateMonitorArgs>;

/** `update_monitor` with the social channels the organization can use. */
export function updateMonitorToolForSources(
  socialSources: readonly SocialSource[]
): ToolDefinition<ReturnType<typeof buildUpdateMonitorArgs>> {
  const fields = monitorSocialQueryFieldNames(socialSources);
  if (fields.length === 0) return updateMonitorTool;
  return {
    ...updateMonitorTool,
    description: `${updateMonitorTool.description} Each social query (${fields.join(" / ")}) adds or replaces that channel; null removes it; query: null removes news. At least one channel must remain. See perigon://reference/channels when recommending channel changes.`,
    parameters: buildUpdateMonitorArgs(socialSources)
  };
}
