import RESEARCH_VIEWER_HTML from "../ui/research-viewer.html?raw";
export { RESEARCH_VIEWER_HTML };
export { RESEARCH_RESOURCE_URI } from "../tools/research/render-research";
export const RESEARCH_RESOURCE_CONTENT_META = {
  ui: {
    domain: "https://mcp.perigon.io",
    csp: { connectDomains: [], resourceDomains: ["https:"] },
    prefersBorder: true,
  },
} as const;
