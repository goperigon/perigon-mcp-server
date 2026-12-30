import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { handleChat } from "../../../worker/handlers/chat";
import { Perigon } from "../../../worker/lib/perigon";
import {
  type AuthIntrospectionResponse,
  HttpError,
} from "../../../worker/types/types";
import { WRITE_TOOL_NAMES } from "../../../worker/mcp/tools/write-tools";
import {
  installFetchMock,
  jsonResponse,
  restoreFetch,
  urlOf,
} from "../../helpers/mock-fetch";

const env = { ANTHROPIC_API_KEY: "sk-ant-test" } as unknown as Env;
const introspectionSpy = spyOn(Perigon.prototype, "introspection");
let errorSpy: ReturnType<typeof spyOn>;

interface AnthropicRequest {
  tools: { name: string }[];
  system: unknown;
}

/** What the chat sent to the model. */
let modelRequest: AnthropicRequest | undefined;

beforeEach(() => {
  modelRequest = undefined;
  errorSpy = spyOn(console, "error").mockImplementation(() => {});
  installFetchMock((input, init) => {
    if (urlOf(input).endsWith("/v1/user")) return jsonResponse({ id: 1 });
    modelRequest = JSON.parse(String(init?.body)) as AnthropicRequest;
    return new Response("stop here", { status: 400 });
  });
});

afterEach(() => {
  errorSpy.mockRestore();
  restoreFetch();
});

afterAll(() => {
  introspectionSpy.mockRestore();
});

function chatRequest(token?: string): Request {
  const headers = new Headers({
    "Content-Type": "application/json",
    Cookie: "session=abc",
  });
  if (token) headers.set("X-Perigon-API-Key", token);
  return new Request("https://mcp.perigon.io/v1/api/chat", {
    method: "POST",
    headers,
    body: JSON.stringify({
      messages: [
        { id: "1", role: "user", parts: [{ type: "text", text: "Hi" }] },
      ],
    }),
  });
}

function introspectAs(result: AuthIntrospectionResponse): void {
  introspectionSpy.mockImplementation(() => Promise.resolve(result));
}

describe("handleChat", () => {
  test("a read-only access token gets a chat without write tools", async () => {
    introspectAs({ scopes: [], organizationId: 1, role: "READ" });

    const response = await handleChat(chatRequest("a.b.c"), env);
    await response.text();

    const names = modelRequest?.tools.map((tool) => tool.name) ?? [];
    expect(names).toContain("list_monitors");
    for (const name of WRITE_TOOL_NAMES) {
      expect(names).not.toContain(name);
      expect(JSON.stringify(modelRequest?.system)).not.toContain(name);
    }
  });

  test("a credential without a reported role keeps the write tools", async () => {
    introspectAs({ scopes: [], organizationId: 1 });

    const response = await handleChat(chatRequest("chat-key-no-role"), env);
    await response.text();

    const names = modelRequest?.tools.map((tool) => tool.name) ?? [];
    for (const name of WRITE_TOOL_NAMES) expect(names).toContain(name);
  });

  test("returns 401 for an expired access token so the client can replace it", async () => {
    introspectionSpy.mockImplementation(() =>
      Promise.reject(new HttpError(401, "Access token has expired.")),
    );
    const response = await handleChat(chatRequest("a.b.c"), env);
    expect(response.status).toBe(401);
    expect(modelRequest).toBeUndefined();
  });

  test("asks a signed-in user without a token to sign in, not to create a key", async () => {
    const response = await handleChat(chatRequest(), env);
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: string };
    expect(body.error).toContain("Sign in with Perigon");
    expect(body.error).not.toMatch(/create/i);
  });
});
