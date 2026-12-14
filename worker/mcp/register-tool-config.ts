/**
 * Config passed to `McpServer.registerTool`. Centralized so unit tests can
 * assert the same metadata that `tools/list` exposes to MCP hosts.
 */
import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { RESULTS_RESOURCE_URI } from "./apps/results-viewer-html";
import { CHART_RESOURCE_URI } from "./apps/chart-viewer-html";
import { EXPORT_RESOURCE_URI } from "./apps/export-viewer-html";
import { resultsOutput } from "./tools/utils/results-view";
import type { SignalToolDefinition } from "./tools/signals/types";
import type { ToolAnnotations, ToolDefinition } from "./tools/types";

/** MCP tool parameter schemas are always Zod objects with a string-keyed shape. */
export type ToolInputSchema = z.ZodObject<z.ZodRawShape>;

export type McpRegisterToolConfig = {
  title: string | undefined;
  description: string;
  inputSchema: ToolInputSchema;
  outputSchema?: ToolInputSchema;
  annotations?: ToolAnnotations;
  _meta?: Record<string, unknown>;
};

const chartOutput = z.object({
  charts: z
    .array(
      z.object({
        chart: z.unknown().optional(),
        png: z.string().nullish(),
        text: z.string().nullish(),
      }),
    )
    .optional(),
});
const exportOutput = z.object({
  export: z
    .object({
      name: z.string().optional(),
      columns: z.array(z.string()),
      rowCount: z.number(),
      preview: z.array(z.record(z.unknown())),
      s3File: z.string().nullable(),
    })
    .optional(),
});

function sharedOutput(meta?: Record<string, unknown>) {
  const ui = meta?.ui;
  if (!ui || typeof ui !== "object" || !("resourceUri" in ui)) return {};
  switch (ui.resourceUri) {
    case RESULTS_RESOURCE_URI:
      return { outputSchema: resultsOutput };
    case CHART_RESOURCE_URI:
      return { outputSchema: chartOutput };
    case EXPORT_RESOURCE_URI:
      return { outputSchema: exportOutput };
    default:
      return {};
  }
}

// The SDK requires a structured object on every successful call with an
// output schema, including a search with no results or a text-only listing.
export function withStructuredFallback<T>(
  config: McpRegisterToolConfig,
  handler: (args: T) => Promise<CallToolResult>,
) {
  if (!config.outputSchema) return handler;
  return async (args: T): Promise<CallToolResult> => {
    const result = await handler(args);
    if (result.isError || result.structuredContent !== undefined) return result;
    return { ...result, structuredContent: {} };
  };
}

export function buildNewsToolRegisterConfig<T extends ToolInputSchema>(
  definition: Omit<ToolDefinition<T>, "createHandler">,
  description: string,
): McpRegisterToolConfig {
  return {
    title: definition.title,
    description,
    inputSchema: definition.parameters.strict(),
    ...(definition.outputSchema
      ? { outputSchema: definition.outputSchema }
      : sharedOutput(definition._meta)),
    annotations: {
      title: definition.title,
      ...definition.annotations,
    },
    ...(definition._meta ? { _meta: definition._meta } : {}),
  };
}

export function buildSignalToolRegisterConfig<T extends ToolInputSchema>(
  def: Omit<SignalToolDefinition<T>, "createHandler">,
): McpRegisterToolConfig {
  return {
    title: def.annotations.title,
    description: def.description,
    inputSchema: def.parameters.strict(),
    ...sharedOutput(def._meta),
    annotations: def.annotations,
    _meta: def._meta,
  };
}
