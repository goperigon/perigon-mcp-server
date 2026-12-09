import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  statsFilterArgs,
  statsFilters,
} from "../../../worker/mcp/tools/schemas/stats";
import { newsStoriesArgs } from "../../../worker/mcp/tools/search/news-stories";
import {
  countLinkedInOperators,
  linkedInPostsArgs,
} from "../../../worker/mcp/tools/social/linkedin-posts";
import {
  CHAINING_REFERENCE,
  FIELDS_REFERENCE,
} from "../../../worker/mcp/reference-resources";
import { MCP_INSTRUCTIONS } from "../../../worker/mcp/instructions";
import { TOOL_DEFINITIONS } from "../../../worker/mcp/tools";
import { SOCIAL_TOOL_DEFINITIONS } from "../../../worker/mcp/tools/social";

describe("MCP stats geo and headline filters", () => {
  it("parses and forwards title, state, city, and sourceCountry filters", () => {
    const parsed = statsFilterArgs.parse({
      q: '"Acme Robotics" AND automation',
      title: "Acme Robotics",
      country: ["us"],
      sourceCountry: ["fr"],
      excludeSourceGroup: ["syndicators"],
      state: ["TX"],
      city: ["Austin"],
    });
    const filters = statsFilters(parsed);
    expect(filters.title).toBe("Acme Robotics");
    expect(filters.sourceCountry).toEqual(["fr"]);
    expect(filters.excludeSourceGroup).toEqual(["syndicators"]);
    expect(filters.state).toEqual(["TX"]);
    expect(filters.city).toEqual(["Austin"]);
  });

  it("exposes companyId and personWikidataId on search_news_stories", () => {
    const parsed = newsStoriesArgs.parse({
      query: "Austin",
      companyId: ["84aa2bb8eee540d0a3d5e3bab09c7d36"],
      personWikidataId: ["Q7407093"],
    });
    expect(parsed.companyId).toEqual(["84aa2bb8eee540d0a3d5e3bab09c7d36"]);
    expect(parsed.personWikidataId).toEqual(["Q7407093"]);
  });
});

describe("MCP LinkedIn operator cap guard", () => {
  it("counts uppercase AND/OR/NOT outside quotes and rejects >5 operators", () => {
    expect(countLinkedInOperators('("Rock AND Roll" or jazz)')).toBe(0);
    expect(
      countLinkedInOperators(
        '("enterprise AI" OR "AI adoption") AND (Europe OR UK OR Germany)',
      ),
    ).toBe(4);
    expect(() =>
      linkedInPostsArgs.parse({
        query: '("enterprise AI" OR "AI adoption") AND (Europe OR UK OR Germany)',
      }),
    ).not.toThrow();
    expect(() =>
      linkedInPostsArgs.parse({
        query:
          '("enterprise AI" OR "AI adoption") AND (Europe OR European OR EU OR UK OR Germany OR France)',
      }),
    ).toThrow(/at most 5 AND\/OR\/NOT operators/);
  });
});

describe("MCP cross-endpoint research playbooks", () => {
  it("includes unindexed fallback, journalist pitching, creator discovery, and news-to-social playbooks", () => {
    expect(CHAINING_REFERENCE).toContain("unindexed-entity fallback");
    expect(CHAINING_REFERENCE).toContain("Journalist pitching");
    expect(CHAINING_REFERENCE).toContain("Creator, influencer, and podcast discovery");
    expect(CHAINING_REFERENCE).toContain("News-to-social bridging");
    expect(CHAINING_REFERENCE).toContain("sampled visible traction");
    expect(CHAINING_REFERENCE).toContain("finance.yahoo.com");
    expect(CHAINING_REFERENCE).toContain("sourceCountry");
    expect(CHAINING_REFERENCE).toContain("CAPTION");
    expect(CHAINING_REFERENCE).toContain("normalized podcast name");
  });

  it("surfaces trigger cues for multi-endpoint playbooks in MCP instructions", () => {
    expect(MCP_INSTRUCTIONS).toContain("journalist pitching");
    expect(MCP_INSTRUCTIONS).toContain("creator/influencer discovery");
    expect(MCP_INSTRUCTIONS).toContain("news-to-social");
    expect(MCP_INSTRUCTIONS).toContain("unindexed-entity fallback");
  });

  it("only references registered MCP tools inside rendered reference resources", () => {
    const registered = new Set([
      ...Object.keys(TOOL_DEFINITIONS),
      ...Object.keys(SOCIAL_TOOL_DEFINITIONS),
    ]);
    const insightsOnlyTools = [
      "get_news_trend",
      "get_user_context",
      "get_linkedin_profile",
      "get_linkedin_profile_posts",
      "render_dashboard",
      "search_docs",
      "web_search",
      "web_fetch",
      "read_skill",
    ];
    const allKnownTools = new Set([...registered, ...insightsOnlyTools]);
    const text = `${FIELDS_REFERENCE}\n${CHAINING_REFERENCE}`;
    const referenced = new Set<string>();
    for (const match of text.matchAll(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g)) {
      if (allKnownTools.has(match[0])) {
        referenced.add(match[0]);
      }
    }
    const unregistered = [...referenced].filter((name) => !registered.has(name));
    expect(unregistered).toEqual([]);
  });

  it("keeps all 8 distributed SKILL.md files in sync across skills, marketplace, raycast, and antigravity", () => {
    const root = join(import.meta.dir, "../../..");
    const newsCopies = [
      "skills/news-research/SKILL.md",
      "marketplace/perigon/skills/perigon-news-research/SKILL.md",
      "raycast/skills/perigon-news-research/SKILL.md",
      "antigravity/perigon/skills/perigon-news-research/SKILL.md",
    ].map((relPath) => readFileSync(join(root, relPath), "utf8"));
    for (const copy of newsCopies.slice(1)) {
      expect(copy).toBe(newsCopies[0]);
    }
    expect(newsCopies[0]).toContain("signal_insights_create_workspace");

    const monitorCopies = [
      "skills/monitor-insights/SKILL.md",
      "marketplace/perigon/skills/perigon-monitor-insights/SKILL.md",
      "raycast/skills/perigon-monitor-insights/SKILL.md",
      "antigravity/perigon/skills/perigon-monitor-insights/SKILL.md",
    ].map((relPath) => readFileSync(join(root, relPath), "utf8"));
    for (const copy of monitorCopies.slice(1)) {
      expect(copy).toBe(monitorCopies[0]);
    }
    expect(monitorCopies[0]).toContain("`STOPPED`");
    expect(monitorCopies[0]).not.toContain("`PAUSED`");
  });
});
