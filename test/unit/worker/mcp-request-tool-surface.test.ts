import { describe, expect, test } from "bun:test";
import { resolveAdvertisedNewsToolsForRequest } from "../../../worker/mcp/request-tool-surface";
import { Scopes } from "../../../worker/types/types";

const NO_SCOPES: Scopes[] = [];
const MCP_ENDPOINT = "https://mcp.perigon.io/v1/mcp";

describe("resolveAdvertisedNewsToolsForRequest", () => {
  test("?tools=all advertises create_monitor and update_monitor", () => {
    const tools = resolveAdvertisedNewsToolsForRequest(
      `${MCP_ENDPOINT}?tools=all`,
      NO_SCOPES,
    );
    expect(tools).toContain("create_monitor");
    expect(tools).toContain("update_monitor");
  });

  test("request without a tools filter advertises monitor edits and research rendering", () => {
    const tools = resolveAdvertisedNewsToolsForRequest(MCP_ENDPOINT, NO_SCOPES);
    expect(tools).toContain("create_monitor");
    expect(tools).toContain("update_monitor");
    expect(tools).toContain("render_research_view");
    expect(tools).not.toContain("watchlists");
    expect(tools).not.toContain("search_news_stories");
    expect(tools).toContain("list_monitors");
  });

  test("research selection retains rendering and excludes monitor edits", () => {
    const tools = resolveAdvertisedNewsToolsForRequest(
      `${MCP_ENDPOINT}?tools=research`,
      NO_SCOPES,
    );
    expect(tools).toContain("render_research_view");
    expect(tools).not.toContain("update_monitor");
  });

  test("?tools=monitoring advertises monitor write tools without explicit all", () => {
    const tools = resolveAdvertisedNewsToolsForRequest(
      `${MCP_ENDPOINT}?tools=monitoring`,
      NO_SCOPES,
    );
    expect(tools).toContain("create_monitor");
    expect(tools).toContain("update_monitor");
  });
});
