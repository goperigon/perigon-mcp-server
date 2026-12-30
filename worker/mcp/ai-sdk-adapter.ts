import { tool } from "ai";
import { z } from "zod";
import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { TOOL_DEFINITIONS, type ToolName } from "./tools";
import { Perigon } from "../lib/perigon";
import {
  buildMcpTelemetryHeaders,
  PLAYGROUND_CHAT_MCP_CLIENT,
} from "../lib/telemetry-headers";
import { resolveActiveTools } from "./tools/selection";
import { SOCIAL_TOOL_DEFINITIONS, type SocialToolName } from "./tools/social";
import { isWriteTool } from "./tools/write-tools";
import type { ToolDefinition } from "./tools/types";
import type { ResultsViewPayload } from "./tools/utils/results-view";

export type AISDKToolOutput =
  | string
  | {
      text: string;
      view: ResultsViewPayload;
    };

// Convert MCP CallToolResult to plain text for model consumption.
export function convertMCPResult(mcpResult: CallToolResult): string {
  if (mcpResult.content?.[0]?.type === "text") {
    return mcpResult.content[0].text;
  }
  return "No results";
}

function extractResultsView(
  mcpResult: CallToolResult,
): ResultsViewPayload | null {
  const view = mcpResult.structuredContent?.view as
    | ResultsViewPayload
    | undefined;
  if (!view || !Array.isArray(view.items) || view.items.length === 0) {
    return null;
  }
  return view;
}

/**
 * Preserves `structuredContent.view` for rich UI rendering in `/mcp` chat
 * while `toModelOutput` keeps the LLM input strictly to compact plain text.
 */
export function convertMCPToolOutput(
  mcpResult: CallToolResult,
): AISDKToolOutput {
  const text = convertMCPResult(mcpResult);
  const view = extractResultsView(mcpResult);
  return view ? { text, view } : text;
}

/**
 * Builds an AI SDK tool map from the Perigon tool registry.
 *
 * @param apiKey - The Perigon API key used to instantiate the client.
 * @param requestedTools - Optional list of tool names to include. When `null`
 *   or omitted, all tools in the registry are included (existing behavior).
 * @param socialToolNames - Social tools to add, already resolved against the
 *   key's social sources and the request filter.
 * @param canWrite - Whether to include the write tools. Without it they are
 *   left out even when requested.
 */
export function createAISDKTools(
  apiKey: string,
  requestedTools?: string[] | null,
  socialToolNames: readonly SocialToolName[] = [],
  canWrite = true
) {
  const tools: Record<string, any> = {};

  const allowedToolNames = (Object.keys(TOOL_DEFINITIONS) as ToolName[]).filter(
    (name) => canWrite || !isWriteTool(name)
  );
  const activeToolNames = resolveActiveTools(
    allowedToolNames,
    requestedTools ?? null
  );
  const activeDefinitions: [string, ToolDefinition][] = [
    ...activeToolNames.map(
      (name): [string, ToolDefinition] => [name, TOOL_DEFINITIONS[name]]
    ),
    ...socialToolNames.map(
      (name): [string, ToolDefinition] => [
        name,
        SOCIAL_TOOL_DEFINITIONS[name],
      ]
    ),
  ];

  for (const [toolName, definition] of activeDefinitions) {
    tools[toolName] = tool({
      description: definition.description,
      // AI SDK v5 renamed `parameters` to `inputSchema`. The internal MCP tool
      // definition still calls this field `parameters` (zod schema) and we
      // simply rename it at the SDK boundary.
      inputSchema: definition.parameters,
      execute: async (
        params: z.infer<typeof definition.parameters>
      ): Promise<AISDKToolOutput> => {
        const perigon = new Perigon(apiKey, undefined, () =>
          buildMcpTelemetryHeaders({
            toolName,
            clientInfo: PLAYGROUND_CHAT_MCP_CLIENT,
          }),
        );
        const mcpTool = definition.createHandler(perigon);
        const result: CallToolResult = await mcpTool(params);
        return convertMCPToolOutput(result);
      },
      toModelOutput: (output: AISDKToolOutput) => ({
        type: "text" as const,
        value: typeof output === "string" ? output : output.text,
      }),
    });
  }

  return tools;
}
