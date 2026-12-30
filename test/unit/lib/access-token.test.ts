import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  AccessTokenError,
  clearAccessToken,
  fetchWithAccessToken,
} from "../../../src/lib/access-token";
import {
  installFetchMock,
  jsonResponse,
  restoreFetch,
  urlOf,
} from "../../helpers/mock-fetch";

const MINUTE_MS = 60_000;

let issued: number;
let lifetimeMs: number;
/** Tokens sent to the API, in order. */
let sent: (string | null)[];
let respond: (token: string | null) => Response;

beforeEach(() => {
  clearAccessToken();
  issued = 0;
  lifetimeMs = 15 * MINUTE_MS;
  sent = [];
  respond = () => jsonResponse({});
  installFetchMock((input, init) => {
    if (urlOf(input) === "/v1/access-token") {
      issued += 1;
      return jsonResponse({
        token: `token-${issued}`,
        expiresAt: new Date(Date.now() + lifetimeMs).toISOString(),
      });
    }
    const token = new Headers(init?.headers).get("X-Perigon-API-Key");
    sent.push(token);
    return respond(token);
  });
});

afterEach(() => {
  clearAccessToken();
  restoreFetch();
});

describe("fetchWithAccessToken", () => {
  test("shares one token request between concurrent calls and reuses the token", async () => {
    await Promise.all([
      fetchWithAccessToken("/v1/api/tools"),
      fetchWithAccessToken("/v1/api/tools"),
    ]);
    await fetchWithAccessToken("/v1/api/tools");

    expect(issued).toBe(1);
    expect(sent).toEqual(["token-1", "token-1", "token-1"]);
  });

  test("replaces a token that is about to expire", async () => {
    lifetimeMs = MINUTE_MS / 2;
    await fetchWithAccessToken("/v1/api/tools");
    await fetchWithAccessToken("/v1/api/tools");
    expect(sent).toEqual(["token-1", "token-2"]);
  });

  test("retries once with a new token after a 401", async () => {
    respond = (token) =>
      token === "token-1"
        ? new Response(null, { status: 401 })
        : jsonResponse({ ok: true });

    const response = await fetchWithAccessToken("/v1/api/tools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });

    expect(response.status).toBe(200);
    expect(sent).toEqual(["token-1", "token-2"]);
  });

  test("gives up after a second 401", async () => {
    respond = () => new Response(null, { status: 401 });

    const error = await fetchWithAccessToken("/v1/api/tools").catch((e) => e);

    expect(error).toBeInstanceOf(AccessTokenError);
    expect(error.status).toBe(401);
    expect(sent).toHaveLength(2);
  });

  test("does not retry other failures", async () => {
    respond = () => new Response(null, { status: 500 });
    const response = await fetchWithAccessToken("/v1/api/tools");
    expect(response.status).toBe(500);
    expect(sent).toHaveLength(1);
  });

  test("explains when the organization has in-app access turned off", async () => {
    installFetchMock(() => new Response(null, { status: 403 }));
    const error = await fetchWithAccessToken("/v1/api/tools").catch((e) => e);
    expect(error).toBeInstanceOf(AccessTokenError);
    expect(error.status).toBe(403);
    expect(error.message).toContain("turned off for your organization");
  });

  test("does not keep a token that arrives after the session was cleared", async () => {
    const request = fetchWithAccessToken("/v1/api/tools");
    clearAccessToken();
    await request;
    await fetchWithAccessToken("/v1/api/tools");
    expect(sent).toEqual(["token-1", "token-2"]);
  });
});
