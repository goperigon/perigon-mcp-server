import { describe, expect, test } from "bun:test";
import {
  resolveNewsToolsForSession,
  resolveSocialToolsForSession,
} from "../../../worker/mcp/tool-registration";
import {
  parseRequestedTools,
  TOOL_PROFILES,
} from "../../../worker/mcp/tools/selection";
import { Scopes, SocialSource } from "../../../worker/types/types";

const NO_SCOPES: Scopes[] = [];

describe("resolveNewsToolsForSession", () => {
  test("default (no requestedTools) excludes opt-in-only tools", () => {
    const active = resolveNewsToolsForSession(NO_SCOPES, null);
    expect(active).not.toContain("update_monitor");
    expect(active).not.toContain("watchlists");
    expect(active).not.toContain("get_top_topics");
    expect(active).not.toContain("get_source_by_id");
    // ...but the always-on seed set is still present.
    expect(active).toContain("search_news_articles");
    expect(active).toContain("get_api_access");
    expect(active).toContain("list_monitors");
  });

  test("default includes create_monitor but not update_monitor", () => {
    const active = resolveNewsToolsForSession(NO_SCOPES, null);
    expect(active).toContain("create_monitor");
    expect(active).not.toContain("update_monitor");
  });

  test("empty requestedTools array behaves like null (no filter)", () => {
    const withNull = resolveNewsToolsForSession(NO_SCOPES, null);
    const withEmpty = resolveNewsToolsForSession(NO_SCOPES, []);
    expect(new Set(withEmpty)).toEqual(new Set(withNull));
  });

  test("explicitAllTools activates opt-in tools including update_monitor", () => {
    const active = resolveNewsToolsForSession(NO_SCOPES, null, true);
    expect(active).toContain("create_monitor");
    expect(active).toContain("update_monitor");
    expect(active).toContain("watchlists");
    expect(active).toContain("get_top_topics");
  });

  test("`monitoring` profile activates create_monitor and update_monitor", () => {
    const active = resolveNewsToolsForSession(
      NO_SCOPES,
      TOOL_PROFILES.monitoring,
    );
    expect(active).toContain("create_monitor");
    expect(active).toContain("update_monitor");
    expect(active).toContain("list_monitors");
  });

  test("`platform` profile activates the full platform tool set, not just get_api_access", () => {
    const active = resolveNewsToolsForSession(
      NO_SCOPES,
      TOOL_PROFILES.platform,
    );
    expect(active).toContain("watchlists");
    expect(active).toContain("create_watchlist");
    expect(active).toContain("update_watchlist");
    expect(active).toContain("source_groups");
    expect(active).toContain("create_source_group");
    expect(active).toContain("update_source_group");
    expect(active).toContain("contact_points");
    expect(active).toContain("article_refresh");
    expect(active).toContain("get_api_access");
  });

  test("`research` profile activates get_top_topics and get_source_by_id", () => {
    const active = resolveNewsToolsForSession(
      NO_SCOPES,
      TOOL_PROFILES.research,
    );
    expect(active).toContain("get_top_topics");
    expect(active).toContain("get_source_by_id");
  });

  test("explicit single opt-in tool name activates just that tool (plus scope-allowed defaults)", () => {
    const active = resolveNewsToolsForSession(NO_SCOPES, ["update_monitor"]);
    expect(active).toEqual(["update_monitor"]);
  });

  test("a genuinely scope-gated tool is not activated by request alone", () => {
    // search_news_stories requires CLUSTERS; requesting it without that
    // scope must not grant it, even though it's an explicit request.
    const active = resolveNewsToolsForSession(NO_SCOPES, [
      "search_news_stories",
    ]);
    expect(active).not.toContain("search_news_stories");
  });

  test("a scope-gated tool activates once its scope is present, via profile or explicit name", () => {
    const active = resolveNewsToolsForSession(
      [Scopes.CLUSTERS],
      ["search_news_stories"],
    );
    expect(active).toContain("search_news_stories");
  });

  test("opt-in tools never leak into the default set for a fully-scoped key", () => {
    const active = resolveNewsToolsForSession(Object.values(Scopes), null);
    expect(active).not.toContain("update_monitor");
    expect(active).not.toContain("watchlists");
    expect(active).not.toContain("get_top_topics");
  });

  test("never returns social tools", () => {
    const active = resolveNewsToolsForSession(
      Object.values(Scopes),
      TOOL_PROFILES.social,
      true,
    );
    expect(active).not.toContain("search_x_posts");
  });
});

describe("resolveSocialToolsForSession", () => {
  test("no social sources → no social tools, even when requested", () => {
    expect(resolveSocialToolsForSession([], null)).toEqual([]);
    expect(resolveSocialToolsForSession([], TOOL_PROFILES.social)).toEqual([]);
  });

  test("each source unlocks only its own tools", () => {
    expect(resolveSocialToolsForSession([SocialSource.X], null)).toEqual([
      "search_x_posts",
    ]);
    expect(resolveSocialToolsForSession([SocialSource.REDDIT], null)).toEqual([
      "search_reddit_posts",
    ]);
    expect(
      resolveSocialToolsForSession([SocialSource.LINKEDIN], null).sort(),
    ).toEqual([
      "get_linkedin_company_posts",
      "get_linkedin_person_activity",
      "search_linkedin_posts",
    ]);
    expect(
      resolveSocialToolsForSession([SocialSource.INSTAGRAM], null),
    ).toEqual(["search_instagram_posts"]);
    expect(resolveSocialToolsForSession([SocialSource.TIKTOK], null)).toEqual([
      "search_tiktok_posts",
    ]);
    expect(resolveSocialToolsForSession([SocialSource.PODCAST], null)).toEqual([
      "search_podcast_episodes",
    ]);
    expect(
      resolveSocialToolsForSession([SocialSource.YOUTUBE], null).sort(),
    ).toEqual(["get_youtube_channel_videos", "search_youtube_videos"]);
  });

  test("unknown future sources are ignored", () => {
    expect(resolveSocialToolsForSession(["BLUESKY"], null)).toEqual([]);
  });

  test("?tools= filter narrows the allowed social tools", () => {
    const allSources = Object.values(SocialSource);
    expect(
      resolveSocialToolsForSession(
        allSources,
        parseRequestedTools("search_reddit_posts,search_news_articles"),
      ),
    ).toEqual(["search_reddit_posts"]);
    expect(
      resolveSocialToolsForSession(allSources, TOOL_PROFILES.minimal),
    ).toEqual([]);
    expect(
      resolveSocialToolsForSession(
        [SocialSource.X],
        parseRequestedTools("social"),
      ),
    ).toEqual(["search_x_posts"]);
  });
});
