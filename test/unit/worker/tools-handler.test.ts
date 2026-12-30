import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { Perigon } from "../../../worker/lib/perigon";
import {
  type AuthIntrospectionResponse,
  HttpError,
} from "../../../worker/types/types";
import { SOCIAL_TOOL_NAMES } from "../../../worker/mcp/tools/social";
import { WRITE_TOOL_NAMES } from "../../../worker/mcp/tools/write-tools";
import {
  installFetchMock,
  jsonResponse,
  restoreFetch,
  urlOf,
} from "../../helpers/mock-fetch";
import {
  PERIGON_CLIENT_HEADER,
  PERIGON_MCP_CLIENT_HEADER,
  PERIGON_MCP_TOOL_HEADER,
} from "../../../worker/lib/telemetry-headers";

let introspectionResult: Record<string, unknown> | HttpError = {
  scopes: [],
  organizationId: 1,
};

// A spy rather than `mock.module`: module mocks outlive this file and would stub
// introspection for every test file that runs after it.
const introspectionSpy = spyOn(Perigon.prototype, "introspection");
beforeAll(() => {
  introspectionSpy.mockImplementation(() =>
    introspectionResult instanceof HttpError
      ? Promise.reject(introspectionResult)
      : Promise.resolve(introspectionResult as AuthIntrospectionResponse),
  );
});
afterAll(() => {
  introspectionSpy.mockRestore();
});
const { handleTools } = await import("../../../worker/handlers/tools");

interface ListedTool {
  name: string;
  socialSource?: string;
}

interface ToolsListBody {
  tools: ListedTool[];
  socialSources: string[] | null;
}

const env = {} as Env;

function listRequest(apiKey?: string): Request {
  const headers = new Headers();
  if (apiKey) headers.set("X-Perigon-API-Key", apiKey);
  return new Request("https://mcp.perigon.io/v1/api/tools", { headers });
}

afterEach(() => {
  restoreFetch();
  introspectionResult = { scopes: [], organizationId: 1 };
});

describe("handleTools GET", () => {
  test("lists every social tool with its social source", async () => {
    const response = await handleTools(listRequest(), env);
    const body = (await response.json()) as ToolsListBody;

    const social = body.tools.filter((tool) => tool.socialSource);
    expect(social.map((tool) => tool.name)).toEqual(SOCIAL_TOOL_NAMES);
    expect(
      body.tools.find((tool) => tool.name === "search_reddit_posts")
        ?.socialSource,
    ).toBe("REDDIT");
    expect(
      body.tools.find((tool) => tool.name === "search_news_articles")
        ?.socialSource,
    ).toBeUndefined();
  });

  test("reports null social sources without an API key", async () => {
    const response = await handleTools(listRequest(), env);
    const body = (await response.json()) as ToolsListBody;
    expect(body.socialSources).toBeNull();
  });

  test("reports the key's social sources from introspection", async () => {
    introspectionResult = {
      scopes: [],
      organizationId: 1,
      socialSources: ["REDDIT"],
    };

    const response = await handleTools(listRequest("tools-key-reddit"), env);
    const body = (await response.json()) as ToolsListBody;
    expect(body.socialSources).toEqual(["REDDIT"]);
  });

  async function listedNames(apiKey?: string): Promise<string[]> {
    const response = await handleTools(listRequest(apiKey), env);
    const body = (await response.json()) as ToolsListBody;
    return body.tools.map((tool) => tool.name);
  }

  test("hides exactly the write tools from a read-only access token", async () => {
    const all = await listedNames();

    introspectionResult = { scopes: [], organizationId: 1, role: "READ" };
    const readOnly = await listedNames("header.payload.signature");

    expect(all.filter((name) => !readOnly.includes(name)).sort()).toEqual(
      [...WRITE_TOOL_NAMES].sort(),
    );
  });

  test("lists the write tools for a WRITE key and when the API reports no role", async () => {
    const all = await listedNames();

    expect(await listedNames("tools-key-no-role")).toEqual(all);
    introspectionResult = { scopes: [], organizationId: 1, role: "WRITE" };
    expect(await listedNames("tools-key-write")).toEqual(all);
  });

  test("keeps the list and reports null when introspection fails", async () => {
    introspectionResult = new HttpError(401, "invalid api key");
    const errorSpy = mock(() => {});
    const original = console.error;
    console.error = errorSpy as typeof console.error;
    try {
      const response = await handleTools(listRequest("tools-key-bad"), env);
      const body = (await response.json()) as ToolsListBody;
      expect(response.status).toBe(200);
      expect(body.tools.length).toBeGreaterThan(0);
      expect(body.socialSources).toBeNull();
      expect(body.tools.map((tool) => tool.name)).not.toContain(
        "create_monitor",
      );
    } finally {
      console.error = original;
    }
  });
});

describe("handleTools POST", () => {
  function runRequest(
    tool: string,
    args: unknown,
    apiKey: string | null = "tools-key-run",
  ): Request {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (apiKey) headers.set("X-Perigon-API-Key", apiKey);
    return new Request("https://mcp.perigon.io/v1/api/tools", {
      method: "POST",
      headers,
      body: JSON.stringify({ tool, args }),
    });
  }

  test("asks the caller to sign in when no credential is sent", async () => {
    const response = await handleTools(
      runRequest("search_people", { name: "Ada" }, null),
      env,
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: string };
    expect(body.error).toContain("Sign in with Perigon");
    expect(body.error).not.toMatch(/create|select/i);
  });

  test("returns 401 for an expired access token so the client can replace it", async () => {
    introspectionResult = new HttpError(401, "Access token has expired.");
    const response = await handleTools(
      runRequest("search_people", { name: "Ada" }, "expired.access.token"),
      env,
    );
    expect(response.status).toBe(401);
  });

  test("refuses a write tool for a read-only access token", async () => {
    introspectionResult = { scopes: [], organizationId: 1, role: "READ" };
    // The default test fetch throws, so reaching the API would not return 403.
    const response = await handleTools(
      runRequest("create_watchlist", { name: "Mine" }, "read.access.token"),
      env,
    );
    expect(response.status).toBe(403);
  });

  test("resolves social tools for execution", async () => {
    installFetchMock((input) =>
      urlOf(input).endsWith("/v1/user")
        ? new Response("unauthorized", { status: 401 })
        : jsonResponse({}),
    );
    const errorSpy = mock(() => {});
    const original = console.error;
    console.error = errorSpy as typeof console.error;
    try {
      // Invalid args stop before the upstream call, proving the lookup found it.
      const response = await handleTools(
        runRequest("search_x_posts", {}),
        env,
      );
      expect(response.status).toBe(400);
    } finally {
      console.error = original;
    }
  });

  test("executes a valid social tool against the upstream API", async () => {
    let socialRequest: {
      url: string;
      authorization: string | null;
      headers: Headers;
    } | null = null;
    installFetchMock((input, init) => {
      const url = urlOf(input);
      if (url.endsWith("/v1/user")) {
        return new Response("unauthorized", { status: 401 });
      }
      socialRequest = {
        url,
        authorization: new Headers(init?.headers).get("Authorization"),
        headers: new Headers(init?.headers),
      };
      return jsonResponse({
        status: 200,
        numResults: 1,
        results: [
          {
            id: "1",
            url: "https://x.com/perigon/status/1",
            text: "hello",
            author: { screenName: "perigon" },
            likes: 3,
          },
        ],
      });
    });

    const response = await handleTools(
      runRequest("search_x_posts", { query: "openai" }),
      env,
    );
    const body = (await response.json()) as { result: string };

    expect(response.status).toBe(200);
    expect(socialRequest?.url).toBe(
      "https://api.perigon.io/v1/social/x/posts?q=openai&searchType=LATEST",
    );
    expect(socialRequest?.authorization).toBe("Bearer tools-key-run");
    expect(socialRequest?.headers.get(PERIGON_CLIENT_HEADER)).toBe("mcp");
    expect(socialRequest?.headers.get(PERIGON_MCP_TOOL_HEADER)).toBe(
      "search_x_posts",
    );
    expect(socialRequest?.headers.get(PERIGON_MCP_CLIENT_HEADER)).toBe(
      "perigon-playground/1.0",
    );
    expect(body.result).toContain(
      '<x_post id="1" url="https://x.com/perigon/status/1" author="@perigon"',
    );
    expect(body.result).toContain("Text: hello");
  });

  test("still returns 404 for unknown tools", async () => {
    const response = await handleTools(runRequest("not_a_tool", {}), env);
    expect(response.status).toBe(404);
  });
});
