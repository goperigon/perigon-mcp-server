import RESULTS_VIEWER_HTML from "../ui/results-viewer.html?raw";

export { RESULTS_VIEWER_HTML };

export const RESULTS_VIEWER_MIME_TYPE = "text/html;profile=mcp-app";
export const RESULTS_RESOURCE_URI = "ui://perigon/results-viewer";

// Per SEP-1865: tool _meta.ui only contains resourceUri; CSP lives on the resource content.
export const RESULTS_TOOL_META = {
  ui: {
    resourceUri: RESULTS_RESOURCE_URI,
  },
} as const;

export const RESULTS_RESOURCE_CONTENT_META = {
  ui: {
    csp: {
      resourceDomains: ["https:"],
    },
    prefersBorder: false,
  },
} as const;
