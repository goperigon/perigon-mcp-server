import { describe, expect, test } from "bun:test";
import {
  renderResearch,
  renderResearchTool,
  researchViewArgs,
} from "../../../worker/mcp/tools/research/render-research";
import { buildNewsToolRegisterConfig } from "../../../worker/mcp/register-tool-config";
const base = {
  title: "Coverage",
  view: "geography" as const,
  context: "get_top_entities; sampled cities; last week",
  metric: "Articles",
  rows: [{ label: "Austin", value: 10 }],
};
describe("research view", () => {
  test("preserves sourced values and returns a usable fallback", () => {
    const result = renderResearch(base);
    expect(result.structuredContent).toEqual(base);
    expect(result.content[0].text).toContain("Articles: 10");
    expect(result.content[0].text).toContain(base.context);
  });
  test("rejects script links, invalid metrics and oversized payloads", () => {
    expect(() =>
      researchViewArgs.parse({
        ...base,
        rows: [{ label: "bad", url: "javascript:alert(1)" }],
      }),
    ).toThrow();
    expect(() =>
      researchViewArgs.parse({ ...base, rows: [{ label: "bad", value: -1 }] }),
    ).toThrow();
    expect(() =>
      researchViewArgs.parse({
        ...base,
        rows: [{ label: "bad", sentiment: 20 }],
      }),
    ).toThrow();
    expect(() =>
      researchViewArgs.parse({ ...base, rows: Array(201).fill(base.rows[0]) }),
    ).toThrow();
  });
  test("requires dates and quantitative values for the appropriate views", () => {
    expect(() => renderResearch({ ...base, view: "timeline" })).toThrow();
    expect(() =>
      renderResearch({ ...base, rows: [{ label: "Missing" }] }),
    ).toThrow();
    expect(renderResearch({ ...base, rows: [] }).content[0].text).toContain(
      "No results",
    );
  });
  test("advertises UI metadata and the exact structured output schema", () => {
    const config = buildNewsToolRegisterConfig(
      renderResearchTool,
      renderResearchTool.description,
    );
    expect(config._meta).toEqual(renderResearchTool._meta);
    expect(config.outputSchema).toBe(researchViewArgs);
    expect(config.annotations?.openWorldHint).toBe(false);
  });
});
