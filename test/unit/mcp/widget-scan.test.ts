import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerWidgets } from "../../../worker/mcp/apps/register-widgets";
import { RESULTS_RESOURCE_URI } from "../../../worker/mcp/apps/results-viewer-html";
import { RESEARCH_RESOURCE_URI } from "../../../worker/mcp/apps/research-viewer-html";
import { EXPORT_RESOURCE_URI } from "../../../worker/mcp/apps/export-viewer-html";
import { CHART_RESOURCE_URI } from "../../../worker/mcp/apps/chart-viewer-html";
import {
  buildNewsToolRegisterConfig,
  buildSignalToolRegisterConfig,
  withStructuredFallback,
} from "../../../worker/mcp/register-tool-config";
import { TOOL_DEFINITIONS } from "../../../worker/mcp/tools";
import { SOCIAL_TOOL_DEFINITIONS } from "../../../worker/mcp/tools/social";
import { SIGNAL_TOOL_DEFINITIONS } from "../../../worker/mcp/tools/signals";
import type { Perigon } from "../../../worker/lib/perigon";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

const journalist = "https://journalists-api-assets.s3.amazonaws.com";
const previousUris = new Map([
  [RESEARCH_RESOURCE_URI, "ui://perigon/research/v1.html"],
  [RESULTS_RESOURCE_URI, "ui://perigon/results-viewer"],
  [CHART_RESOURCE_URI, "ui://signal-insights/chart-viewer"],
  [EXPORT_RESOURCE_URI, "ui://signal-insights/export-viewer"],
]);
const policies = new Map([
  [RESEARCH_RESOURCE_URI, [journalist, "https://images.perigon.io"]],
  [
    RESULTS_RESOURCE_URI,
    [
      journalist,
      "https://people-api-assets.s3.amazonaws.com",
      "https://company-api-assets.s3.us-east-2.amazonaws.com",
    ],
  ],
  [CHART_RESOURCE_URI, ["https://cdn.jsdelivr.net"]],
  [EXPORT_RESOURCE_URI, []],
]);

test("every widget is discoverable and readable with explicit, bounded permissions", async () => {
  const server = new McpServer({ name: "perigon", version: "test" });
  const api = {
    searchCompanies: async () => ({ numResults: 0, results: [] }),
    listMonitors: async () => ({ total: 0, data: [] }),
  } as unknown as Perigon;
  const definitions = { ...TOOL_DEFINITIONS, ...SOCIAL_TOOL_DEFINITIONS };
  for (const def of Object.values(definitions)) {
    if (def.name in SIGNAL_TOOL_DEFINITIONS) continue;
    const config = buildNewsToolRegisterConfig(def, def.description);
    server.registerTool(
      def.name,
      config,
      withStructuredFallback(config, def.createHandler(api)),
    );
  }
  for (const def of Object.values(SIGNAL_TOOL_DEFINITIONS)) {
    const config = buildSignalToolRegisterConfig(def);
    const handler = async (): Promise<CallToolResult> => ({
      content: [{ type: "text", text: "Fixture" }],
      structuredContent:
        def.name === "signal_insights_preview_chart"
          ? { charts: [{ chart: { type: "pie" }, png: null }] }
          : {
              export: {
                columns: ["name"],
                rowCount: 1,
                preview: [{ name: "Example" }],
                s3File: null,
              },
            },
    });
    server.registerTool(
      def.name,
      config,
      withStructuredFallback(config, handler),
    );
  }
  registerWidgets(server, new Set(Object.keys(definitions)), true);
  const client = new Client({ name: "widget-check", version: "1" });
  const [left, right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right);
    await client.connect(left);
    const { tools } = await client.listTools();
    const { resources } = await client.listResources();
    const links = new Set<string>();
    for (const tool of tools) {
      const ui = tool._meta?.ui as { resourceUri?: string } | undefined;
      if (!ui) continue;
      expect(tool.outputSchema?.type, tool.name).toBe("object");
      expect(ui.resourceUri, tool.name).toMatch(/^ui:\/\//);
      links.add(ui.resourceUri!);
      for (const key of [
        "readOnlyHint",
        "openWorldHint",
        "destructiveHint",
      ] as const)
        expect(typeof tool.annotations?.[key], tool.name).toBe("boolean");
    }
    expect(links).toEqual(new Set(policies.keys()));
    expect(new Set(resources.map(({ uri }) => uri))).toEqual(
      new Set([...links, ...previousUris.values()]),
    );
    for (const uri of links) {
      expect(uri).toEndWith("/v2.html");
      const mimeType = resources.find((resource) => resource.uri === uri)?.mimeType;
      expect(mimeType).toBe("text/html;profile=mcp-app");
      const {
        contents: [resource],
      } = await client.readResource({ uri });
      expect(resource.uri).toBe(uri);
      expect(resource.mimeType).toBe(mimeType);
      const previousUri = previousUris.get(uri)!;
      const previous = await client.readResource({ uri: previousUri });
      expect(previous.contents).toEqual([{ ...resource, uri: previousUri }]);
      expect(resource._meta?.ui).toMatchObject({
        domain: "https://mcp.perigon.io",
        csp: { connectDomains: [], resourceDomains: policies.get(uri) },
      });
      if (!("text" in resource)) throw new Error("Expected HTML for " + uri);
      const html = resource.text;
      expect(html).toContain("ui/initialize");
      expect(html).toContain("ui/notifications/tool-result");
      expect(html).toContain("ev.source !== window.parent");
      expect(html).not.toContain("/* approved-image-origins */");
      expect(html).not.toMatch(/<iframe\b/i);
      if (uri === RESEARCH_RESOURCE_URI || uri === RESULTS_RESOURCE_URI) {
        const policy = html.match(/const imageOrigins = new Set\((\[.*?\])\)/);
        expect(JSON.parse(policy![1])).toEqual(policies.get(uri));
        expect(html).toContain("imageOrigins.has(url.origin)");
      }
      if (uri === CHART_RESOURCE_URI)
        expect(html).toContain('integrity="sha384-');
    }
    for (const [name, args] of [
      [
        "render_research_view",
        {
          title: "Coverage",
          context: "Test",
          metric: "Articles",
          view: "stories",
          rows: [{ label: "Example" }],
        },
      ],
      ["search_companies", { query: "Empty" }],
      ["list_monitors", {}],
      ["list_monitors", { status: ["ACTIVE"] }],
      [
        "signal_insights_preview_chart",
        { workspace: "example", code: "fixture" },
      ],
      [
        "signal_insights_export_events",
        {
          workspace: "example",
          signalUuids: ["12345678-1234-4123-8123-123456789abc"],
        },
      ],
    ] as const) {
      const result = await client.callTool({ name, arguments: args });
      expect(result.isError, JSON.stringify(result.content)).not.toBe(true);
      expect(result.structuredContent).toBeDefined();
      if (name === "search_companies")
        expect(result.structuredContent).toEqual({});
      if (name === "render_research_view")
        expect(result.structuredContent).toEqual(args);
    }
  } finally {
    await client.close();
    await server.close();
  }
});
