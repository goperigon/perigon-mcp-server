import { afterEach, describe, expect, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  convertMCPResult,
  convertMCPToolOutput,
  createAISDKTools,
} from "../../../worker/mcp/ai-sdk-adapter";
import { TOOL_DEFINITIONS } from "../../../worker/mcp/tools";
import {
  SOCIAL_TOOL_DEFINITIONS,
  SOCIAL_TOOL_NAMES,
} from "../../../worker/mcp/tools/social";
import {
  PERIGON_CLIENT_HEADER,
  PERIGON_MCP_CLIENT_HEADER,
  PERIGON_MCP_TOOL_HEADER,
} from "../../../worker/lib/telemetry-headers";
import {
  installFetchMock,
  jsonResponse,
  restoreFetch,
  urlOf,
} from "../../helpers/mock-fetch";

afterEach(() => {
  restoreFetch();
});

describe("convertMCPResult", () => {
  test("returns the first text content", () => {
    expect(
      convertMCPResult({
        content: [{ type: "text", text: "hello" }],
      } satisfies CallToolResult)
    ).toBe("hello");
  });

  test('returns "No results" for empty content', () => {
    expect(convertMCPResult({ content: [] } satisfies CallToolResult)).toBe("No results");
    expect(
      convertMCPResult({ content: undefined } as unknown as CallToolResult)
    ).toBe("No results");
  });

  test('returns "No results" for non-text content', () => {
    expect(
      convertMCPResult({
        content: [{ type: "image", data: "...", mimeType: "image/png" }],
      } satisfies CallToolResult)
    ).toBe("No results");
  });
});

describe("convertMCPToolOutput & toModelOutput", () => {
  test("returns plain string when structuredContent.view is absent or empty", () => {
    expect(
      convertMCPToolOutput({
        content: [{ type: "text", text: "plain" }],
      } satisfies CallToolResult),
    ).toBe("plain");

    expect(
      convertMCPToolOutput({
        content: [{ type: "text", text: "empty view" }],
        structuredContent: { view: { kind: "articles", title: "A", items: [] } },
      } satisfies CallToolResult),
    ).toBe("empty view");
  });

  test("preserves structuredContent.view alongside text for rich UI rendering", () => {
    const view = {
      kind: "companies" as const,
      title: "Companies",
      items: [{ title: "Acme", imageUrl: "https://cdn.example.com/acme.png", imageShape: "logo" as const }],
    };
    const out = convertMCPToolOutput({
      content: [{ type: "text", text: "<company>Acme</company>" }],
      structuredContent: { view },
    } satisfies CallToolResult);

    expect(out).toEqual({ text: "<company>Acme</company>", view });

    const tools = createAISDKTools("fake-key", ["search_companies"]);
    const modelOutput = tools.search_companies.toModelOutput(out);
    expect(modelOutput).toEqual({
      type: "text",
      value: "<company>Acme</company>",
    });
  });
});

describe("createAISDKTools", () => {
  test("produces one tool entry per TOOL_DEFINITIONS key", () => {
    const tools = createAISDKTools("fake-key");
    const expected = Object.keys(TOOL_DEFINITIONS).sort();
    const actual = Object.keys(tools).sort();
    expect(actual).toEqual(expected);
  });

  test("each tool exposes description and inputSchema (AI SDK v5 shape)", () => {
    const tools = createAISDKTools("fake-key");
    for (const [name, tool] of Object.entries(tools)) {
      expect(typeof tool.description, `${name}.description`).toBe("string");
      // The v5 contract is `inputSchema`, not `parameters`. We pin this so a
      // future SDK rename or accidental revert is caught.
      expect(tool.inputSchema, `${name}.inputSchema`).toBeDefined();
      expect(tool.inputSchema).toBe(
        TOOL_DEFINITIONS[name as keyof typeof TOOL_DEFINITIONS].parameters
      );
      expect(typeof tool.execute, `${name}.execute`).toBe("function");
    }
  });

  test("passing null for requestedTools returns all tools (same as omitting)", () => {
    const tools = createAISDKTools("fake-key", null);
    const expected = Object.keys(TOOL_DEFINITIONS).sort();
    expect(Object.keys(tools).sort()).toEqual(expected);
  });

  test("filters down to a single tool when one name is requested", () => {
    const tools = createAISDKTools("fake-key", ["search_news_articles"]);
    expect(Object.keys(tools)).toEqual(["search_news_articles"]);
    expect(tools["search_news_articles"]).toBeDefined();
  });

  test("filters down to the requested subset when multiple names are provided", () => {
    const requested = ["search_news_articles", "search_people"] as const;
    const tools = createAISDKTools("fake-key", [...requested]);
    expect(Object.keys(tools).sort()).toEqual([...requested].sort());
  });

  test("excluded tools are absent from the result", () => {
    const tools = createAISDKTools("fake-key", ["search_news_articles"]);
    const allNames = Object.keys(TOOL_DEFINITIONS);
    const excluded = allNames.filter((n) => n !== "search_news_articles");
    for (const name of excluded) {
      expect(tools[name], `${name} should be absent`).toBeUndefined();
    }
  });

  test("still exposes correct inputSchema and execute on a filtered tool", () => {
    const tools = createAISDKTools("fake-key", ["search_people"]);
    const t = tools["search_people"];
    expect(t).toBeDefined();
    expect(t.inputSchema).toBe(TOOL_DEFINITIONS["search_people"].parameters);
    expect(typeof t.execute).toBe("function");
  });

  test("excludes social tools unless they are passed", () => {
    const tools = createAISDKTools("fake-key");
    for (const name of SOCIAL_TOOL_NAMES) {
      expect(tools[name], `${name} should be absent`).toBeUndefined();
    }
  });

  test("adds the given social tools alongside the requested news tools", () => {
    const tools = createAISDKTools(
      "fake-key",
      ["search_news_articles", "search_reddit_posts"],
      ["search_reddit_posts"]
    );
    expect(Object.keys(tools).sort()).toEqual([
      "search_news_articles",
      "search_reddit_posts",
    ]);
    expect(tools["search_reddit_posts"].inputSchema).toBe(
      SOCIAL_TOOL_DEFINITIONS["search_reddit_posts"].parameters
    );
    expect(typeof tools["search_reddit_posts"].execute).toBe("function");
  });
});

describe("createAISDKTools chat telemetry", () => {
  test("execute sends per-tool headers and playground chat client on upstream fetch", async () => {
    const captured: Array<{ url: string; headers: Headers }> = [];
    installFetchMock((input, init) => {
      const url = urlOf(input);
      if (url.includes("/articles/all") || url.includes("/people/all")) {
        captured.push({ url, headers: new Headers(init?.headers) });
        if (url.includes("/articles/all")) {
          return jsonResponse({ status: 200, numResults: 0, articles: [] });
        }
        return jsonResponse({ status: 200, numResults: 0, results: [] });
      }
      return jsonResponse({});
    });

    const tools = createAISDKTools("chat-telemetry-key", [
      "search_news_articles",
      "search_people",
    ]);

    await tools.search_news_articles.execute({ query: "ai" });
    await tools.search_people.execute({ name: "Ada" });

    expect(captured).toHaveLength(2);

    const articlesCall = captured.find((entry) =>
      entry.url.includes("/articles/all"),
    );
    const peopleCall = captured.find((entry) =>
      entry.url.includes("/people/all"),
    );
    expect(articlesCall).toBeDefined();
    expect(peopleCall).toBeDefined();

    for (const [call, toolName] of [
      [articlesCall!, "search_news_articles"],
      [peopleCall!, "search_people"],
    ] as const) {
      expect(call.headers.get(PERIGON_CLIENT_HEADER)).toBe("mcp");
      expect(call.headers.get(PERIGON_MCP_TOOL_HEADER)).toBe(toolName);
      expect(call.headers.get(PERIGON_MCP_CLIENT_HEADER)).toBe(
        "perigon-playground-chat/1.0",
      );
      expect(call.headers.get("Authorization")).toBe(
        "Bearer chat-telemetry-key",
      );
    }
  });
});
