import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { handleAccessToken } from "../../../worker/handlers/access-token";
import {
  installFetchMock,
  jsonResponse,
  restoreFetch,
  urlOf,
} from "../../helpers/mock-fetch";

const env = {} as Env;
const EXPIRES_AT = "2026-12-30T12:15:00Z";

function tokenRequest(method = "POST"): Request {
  return new Request("https://mcp.perigon.io/v1/access-token", {
    method,
    headers: { Cookie: "session=abc" },
  });
}

let errorSpy: ReturnType<typeof spyOn>;

beforeEach(() => {
  errorSpy = spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
  restoreFetch();
});

describe("handleAccessToken", () => {
  test("forwards the session cookie and returns only the token and its expiry", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    installFetchMock((input, init) => {
      calls.push({ url: urlOf(input), init });
      return jsonResponse(
        { token: "a.b.c", expiresAt: EXPIRES_AT, extra: "ignored" },
        { headers: { "Set-Cookie": "session=other" } },
      );
    });

    const response = await handleAccessToken(tokenRequest(), env);

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://api.perigon.io/v1/apiKeys/access-token",
    );
    expect(calls[0].init?.method).toBe("POST");
    expect(calls[0].init?.body).toBeUndefined();
    expect(new Headers(calls[0].init?.headers).get("Cookie")).toBe(
      "session=abc",
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Set-Cookie")).toBeNull();
    const body: unknown = await response.json();
    expect(body).toEqual({
      token: "a.b.c",
      expiresAt: EXPIRES_AT,
    });
  });

  test("rejects other methods without calling the API", async () => {
    installFetchMock(() => {
      throw new Error("should not be called");
    });
    const response = await handleAccessToken(tokenRequest("GET"), env);
    expect(response.status).toBe(405);
  });

  test.each([
    [401, 401],
    [403, 403],
    [404, 502],
    [500, 502],
  ])("maps an upstream %i to %i", async (upstream, expected) => {
    installFetchMock(() => new Response("upstream detail", { status: upstream }));
    const response = await handleAccessToken(tokenRequest(), env);
    expect(response.status).toBe(expected);
    expect(await response.text()).not.toContain("upstream detail");
  });

  test("returns 502 for an unexpected body or a network failure", async () => {
    installFetchMock(() => jsonResponse({ expiresAt: EXPIRES_AT }));
    expect((await handleAccessToken(tokenRequest(), env)).status).toBe(502);

    installFetchMock(() => {
      throw new Error("network down");
    });
    expect((await handleAccessToken(tokenRequest(), env)).status).toBe(502);
  });
});
