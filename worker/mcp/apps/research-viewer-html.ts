import {
  widgetMetadata,
  withImagePolicy,
  researchImages,
} from "./widget-policy";
import template from "../ui/research-viewer.html?raw";
export const RESEARCH_VIEWER_HTML = withImagePolicy(template, researchImages);
export { RESEARCH_RESOURCE_URI } from "../tools/research/render-research";
export const RESEARCH_RESOURCE_CONTENT_META = widgetMetadata(
  researchImages,
  true,
);
