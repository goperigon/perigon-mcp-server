import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { clearAccessToken } from "../../../src/lib/access-token";
import {
  buildChatApiPath,
  createChatTransport,
} from "../../../src/lib/chat-transport";
import {
  installFetchMock,
  jsonResponse,
  restoreFetch,
  urlOf,
} from "../../helpers/mock-fetch";

beforeEach(clearAccessToken);
afterEach(restoreFetch);

describe("buildChatApiPath", () => {
  test("omits the tool parameter when all tools are active", () => {
    expect(buildChatApiPath(null)).toBe("/v1/api/chat");
    expect(buildChatApiPath([])).toBe("/v1/api/chat");
  });

  test("adds a single selected tool", () => {
    expect(buildChatApiPath(["search_news_articles"])).toBe(
      "/v1/api/chat?tool=search_news_articles"
    );
  });

  test("adds multiple selected tools as a comma-separated query parameter", () => {
    expect(
      buildChatApiPath(["search_news_articles", "search_people"])
    ).toBe("/v1/api/chat?tool=search_news_articles,search_people");
  });
});

describe("createChatTransport", () => {
  test("reads selected tools at send time from getSelectedTools", async () => {
    const urls: string[] = [];
    let selectedTools: string[] | null = ["search_news_articles"];

    installFetchMock((input) => {
      if (urlOf(input) === TOKEN_PATH) return tokenResponse();
      urls.push(urlOf(input));
      return new Response("fail", { status: 500 });
    });

    const transport = createChatTransport({
      getSelectedTools: () => selectedTools,
      onUnauthorized: () => undefined,
    });

    await expect(sendWithTransport(transport)).rejects.toThrow("fail");

    selectedTools = ["search_people"];

    await expect(sendWithTransport(transport)).rejects.toThrow("fail");

    expect(urls).toEqual([
      "/v1/api/chat?tool=search_news_articles",
      "/v1/api/chat?tool=search_people",
    ]);
  });

  test("sends the access token with the JSON body", async () => {
    let headers = new Headers();
    installFetchMock((input, init) => {
      if (urlOf(input) === TOKEN_PATH) return tokenResponse();
      headers = new Headers(init?.headers);
      return new Response("fail", { status: 500 });
    });

    const transport = createChatTransport({ onUnauthorized: () => undefined });
    await expect(sendWithTransport(transport)).rejects.toThrow("fail");

    expect(headers.get("X-Perigon-API-Key")).toBe("a.b.c");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  test("reports an ended session", async () => {
    installFetchMock(() => new Response(null, { status: 401 }));
    const onUnauthorized = mock(() => undefined);

    const transport = createChatTransport({ onUnauthorized });
    await expect(sendWithTransport(transport)).rejects.toThrow(
      "Sign in again",
    );

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});

const TOKEN_PATH = "/v1/access-token";

function tokenResponse(): Response {
  return jsonResponse({
    token: "a.b.c",
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  });
}

function sendWithTransport(
  transport: ReturnType<typeof createChatTransport>
): Promise<ReadableStream> {
  return transport.sendMessages({
    chatId: "test-chat",
    messages: [],
    abortSignal: undefined,
    body: undefined,
    headers: undefined,
    metadata: undefined,
    trigger: "submit-message",
    messageId: undefined,
  } as Parameters<typeof transport.sendMessages>[0]);
}
