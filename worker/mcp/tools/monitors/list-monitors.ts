import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../../lib/perigon";
import type { MonitorDto } from "../../../types/monitors";
import { RESEARCH_RESOURCE_URI } from "../research/render-research";
import { ToolCallback, ToolDefinition } from "../types";
import {
  monitorClassificationType,
  monitorPaginationArgs,
  monitorStatus
} from "../schemas/monitors";
import { noResults, toolResult } from "../utils/formatting";
import { createErrorMessage } from "../utils/error-handling";
import { formatMonitorList } from "../utils/monitor-formatting";

export const listMonitorsArgs = monitorPaginationArgs.extend({
  uuid: z
    .array(z.string().uuid())
    .optional()
    .describe("Filter by one or more monitor UUIDs."),
  name: z
    .string()
    .optional()
    .describe("Filter by monitor name using a case-insensitive partial match."),
  status: z
    .array(monitorStatus)
    .optional()
    .describe(
      "Filter by lifecycle status. Archived monitors are excluded when omitted."
    ),
  classificationType: z
    .array(monitorClassificationType)
    .optional()
    .describe("Filter by EVENT, MENTIONS, or TOPIC classification."),
  sortBy: z.enum(["createdAt", "updatedAt"]).default("createdAt")
});

const MONITOR_ACTIVITY_TIMEOUT_MS = 4_000;

async function withActivityTimeout<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Activity lookup timed out")),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function monitorRow(perigon: Perigon, monitor: MonitorDto) {
  const uuid = encodeURIComponent(monitor.uuid);
  const row = {
    label: monitor.name,
    group: monitor.classificationType ?? undefined,
    imageUrl: `https://images.perigon.io/${uuid}`,
    url: `https://perigon.io/monitors/${uuid}`,
    updatedAt: monitor.updatedAt,
  };
  const latest = {
    page: 0,
    size: 1,
    sortBy: "createdAt",
    sortOrder: "desc",
  } as const;
  const snippet = (value: string) => {
    const text = value.replace(/\s+/g, " ").trim();
    return text.length > 300 ? text.slice(0, 299) + "…" : text;
  };
  try {
    return await withActivityTimeout(
      monitorRowActivity(perigon, monitor, row, latest, snippet),
      MONITOR_ACTIVITY_TIMEOUT_MS,
    );
  } catch {
    return { ...row, detail: "Latest activity unavailable." };
  }
}

async function monitorRowActivity(
  perigon: Perigon,
  monitor: MonitorDto,
  row: {
    label: string;
    group: string | undefined;
    imageUrl: string;
    url: string;
    updatedAt: string;
  },
  latest: {
    page: 0;
    size: 1;
    sortBy: "createdAt";
    sortOrder: "desc";
  },
  snippet: (value: string) => string,
) {
  if (monitor.classificationType === "TOPIC") {
      const { data: [briefing] } = await perigon.getMonitorNewsletters(
        monitor.uuid,
        latest,
      );
      if (briefing)
        return {
          ...row,
          activity: "Latest briefing",
          detail: snippet(briefing.title),
          date: briefing.createdAt,
        };
    } else if (monitor.classificationType) {
      const { data: [event] } = await perigon.getMonitorEvents(monitor.uuid, latest);
      if (event) {
        const title = event.data?.title;
        const detail =
          event.summary?.trim() ||
          (typeof title === "string" && title.trim()) ||
          event.eventType;
        return { ...row, activity: "Latest event", detail: snippet(detail), date: event.createdAt };
      }
    }
    const { data: [summary] } = await perigon.getMonitorSummaries(monitor.uuid, latest);
    if (summary)
      return { ...row, activity: "Latest summary", detail: snippet(summary.text), date: summary.createdAt };
    return { ...row, detail: "No activity yet." };
}

export function listMonitors(perigon: Perigon): ToolCallback<typeof listMonitorsArgs> {
  return async (
    args: z.infer<typeof listMonitorsArgs>
  ): Promise<CallToolResult> => {
    try {
      const result = await perigon.listMonitors(args);
      if (args.status?.length && args.status.every((status) => status === "ACTIVE")) {
        const monitors = result.data.filter((monitor) => monitor.status === "ACTIVE");
        const rows: Awaited<ReturnType<typeof monitorRow>>[] = [];
        for (let offset = 0; offset < monitors.length; offset += 5) {
          const batch = await Promise.all(
            monitors.slice(offset, offset + 5).map((monitor) => monitorRow(perigon, monitor)),
          );
          rows.push(...batch);
        }
        const text = monitors.length
          ? formatMonitorList(monitors, result.total, args.page, args.size)
          : result.total
            ? "No active monitors on this page."
            : "No active monitors found.";
        const activity = rows.map((row) =>
          `${row.label}: ${
            "activity" in row && "date" in row
              ? `${row.activity} (${row.date}): `
              : ""
          }${row.detail}`,
        );
        return toolResult([text, ...activity].join("\n"), {
          view: "monitors",
          title: "Active monitors",
          metric: "Monitors",
          context: result.total
            ? `Page ${args.page + 1} · ${rows.length} of ${result.total} matching active monitors`
            : "No active monitors match this request.",
          rows,
        });
      }
      if (result.total === 0 || result.data.length === 0) return noResults;
      return toolResult(
        formatMonitorList(result.data, result.total, args.page, args.size)
      );
    } catch (error) {
      console.error("Error listing monitors:", error);
      return toolResult(
        `Error: Failed to list monitors: ${await createErrorMessage(error)}`
      );
    }
  };
}

export const listMonitorsTool = {
  name: "list_monitors",
  title: "List monitors",
  description:
    "List and search the authenticated user's Perigon monitors. Pass status: [ACTIVE] to show active monitors with images, latest events or briefings, and monitor update dates. Use this first to discover monitor UUIDs, inspect statuses, or find monitors by name or classification. Archived monitors are excluded unless explicitly requested.",
  parameters: listMonitorsArgs,
  // Only the active-only filter produces cards. Other listings return text.
  outputSchema: z.object({
    view: z.literal("monitors"),
    title: z.string(),
    context: z.string(),
    metric: z.string(),
    rows: z.array(z.object({
      label: z.string(),
      group: z.string().optional(),
      imageUrl: z.string(),
      url: z.string(),
      updatedAt: z.string(),
      activity: z.string().optional(),
      date: z.string().optional(),
      detail: z.string(),
    })),
  }).partial(),
  _meta: { ui: { resourceUri: RESEARCH_RESOURCE_URI } },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  },
  createHandler: (perigon: Perigon) => listMonitors(perigon),
} satisfies ToolDefinition<typeof listMonitorsArgs>;
