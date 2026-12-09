import { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Perigon } from "../../lib/perigon";

/**
 * Callback function type for MCP tools
 */
export type ToolCallback<T extends z.ZodObject<any> = z.ZodObject<any>> = (
  args: z.infer<T>,
) => Promise<CallToolResult>;

export interface ToolAnnotations {
  /** Human-readable label for MCP host tool directories (e.g. Claude connector review). */
  title?: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint?: boolean;
  openWorldHint: boolean;
}

/**
 * Tool definition interface for MCP tools
 */
export interface ToolDefinition<T extends z.ZodObject<any> = z.ZodObject<any>> {
  name: string;
  title: string;
  description: string;
  parameters: T;
  annotations: ToolAnnotations;
  _meta?: Record<string, unknown>;
  outputSchema?: z.ZodObject<z.ZodRawShape>;
  createHandler: (perigon: Perigon) => ToolCallback<T>;
}

/**
 * Constants used across tools
 */
export const CONSTANTS = {
  DEFAULT_PAGE_SIZE: 10,
} as const;
