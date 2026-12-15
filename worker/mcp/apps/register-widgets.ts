import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { widgetMetadata } from "./widget-policy";
import {
  RESEARCH_VIEWER_HTML,
  RESEARCH_RESOURCE_URI,
  RESEARCH_RESOURCE_CONTENT_META,
} from "./research-viewer-html";
import {
  CHART_VIEWER_HTML,
  CHART_VIEWER_MIME_TYPE,
  CHART_RESOURCE_URI,
  CHART_RESOURCE_CONTENT_META,
} from "./chart-viewer-html";
import {
  EXPORT_VIEWER_HTML,
  EXPORT_VIEWER_MIME_TYPE,
  EXPORT_RESOURCE_URI,
  EXPORT_RESOURCE_CONTENT_META,
} from "./export-viewer-html";
import {
  RESULTS_VIEWER_HTML,
  RESULTS_VIEWER_MIME_TYPE,
  RESULTS_RESOURCE_URI,
  RESULTS_RESOURCE_CONTENT_META,
} from "./results-viewer-html";

// Use the same registration path in the Worker and the in-memory scan test.
export function registerWidgets(
  server: McpServer,
  tools: ReadonlySet<string>,
  includeSignals: boolean,
) {
  function register(
    name: string,
    uri: string,
    previousUri: string,
    mimeType: string,
    text: string,
    _meta: ReturnType<typeof widgetMetadata>,
  ) {
    // Hosts can keep the previous tool definitions until the next approved scan.
    // Both addresses serve the same compatible widget under the same permissions.
    for (const address of [uri, previousUri]) {
      const resourceName = address === uri ? name : name + "-legacy";
      server.registerResource(resourceName, address, { mimeType }, () => ({
        contents: [{ uri: address, mimeType, text, _meta }],
      }));
    }
  }

  register(
    "perigon-results-viewer",
    RESULTS_RESOURCE_URI,
    "ui://perigon/results-viewer",
    RESULTS_VIEWER_MIME_TYPE,
    RESULTS_VIEWER_HTML,
    RESULTS_RESOURCE_CONTENT_META,
  );
  if (tools.has("render_research_view") || tools.has("list_monitors")) {
    register(
      "perigon-research",
      RESEARCH_RESOURCE_URI,
      "ui://perigon/research/v1.html",
      "text/html;profile=mcp-app",
      RESEARCH_VIEWER_HTML,
      RESEARCH_RESOURCE_CONTENT_META,
    );
  }
  if (!includeSignals) return;
  register(
    "signal-insights-chart-viewer",
    CHART_RESOURCE_URI,
    "ui://signal-insights/chart-viewer",
    CHART_VIEWER_MIME_TYPE,
    CHART_VIEWER_HTML,
    CHART_RESOURCE_CONTENT_META,
  );
  register(
    "signal-insights-export-viewer",
    EXPORT_RESOURCE_URI,
    "ui://signal-insights/export-viewer",
    EXPORT_VIEWER_MIME_TYPE,
    EXPORT_VIEWER_HTML,
    EXPORT_RESOURCE_CONTENT_META,
  );
}
