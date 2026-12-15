import { widgetMetadata, withImagePolicy, resultImages } from "./widget-policy";
import template from "../ui/results-viewer.html?raw";

export const RESULTS_VIEWER_HTML = withImagePolicy(template, resultImages);

export const RESULTS_VIEWER_MIME_TYPE = "text/html;profile=mcp-app";
export const RESULTS_RESOURCE_URI = "ui://perigon/results-viewer/v2.html";

// Per SEP-1865: tool _meta.ui only contains resourceUri; CSP lives on the resource content.
export const RESULTS_TOOL_META = {
  ui: {
    resourceUri: RESULTS_RESOURCE_URI,
  },
} as const;

export const RESULTS_RESOURCE_CONTENT_META = widgetMetadata(resultImages);
