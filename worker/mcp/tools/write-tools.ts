import type { ApiKeyRole } from "../../types/types";

/**
 * Tools that change data in the Perigon account. The API rejects them for
 * read-only credentials, so those sessions never see them.
 *
 * Signal Insights tools are not here: they only write to their own workspace.
 */
export const WRITE_TOOL_NAMES = [
  "create_monitor",
  "update_monitor",
  "set_monitor_status",
  "create_watchlist",
  "update_watchlist",
  "create_source_group",
  "update_source_group",
] as const;

const WRITE_TOOLS = new Set<string>(WRITE_TOOL_NAMES);

export function isWriteTool(toolName: string): boolean {
  return WRITE_TOOLS.has(toolName);
}

/**
 * Whether a credential with this introspected role gets the write tools.
 *
 * API versions that predate key roles don't return one. Their sessions keep the
 * write tools, as before roles existed, and the API has the final say.
 */
export function canUseWriteTools(role: ApiKeyRole | undefined): boolean {
  return role !== "READ";
}
