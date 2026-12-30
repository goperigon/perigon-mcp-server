import { describe, expect, test } from "bun:test";
import { resolvePerigonApiKey } from "../../../worker/lib/resolve-perigon-api-key";

function requestWith(headers: Record<string, string>): Request {
  return new Request("https://localhost/", { headers });
}

describe("resolvePerigonApiKey", () => {
  test("returns the X-Perigon-API-Key header", () => {
    expect(
      resolvePerigonApiKey(requestWith({ "X-Perigon-API-Key": "explicit-key" })),
    ).toBe("explicit-key");
  });

  test("returns null for a missing or blank header", () => {
    expect(resolvePerigonApiKey(requestWith({}))).toBeNull();
    expect(
      resolvePerigonApiKey(requestWith({ "X-Perigon-API-Key": "   " })),
    ).toBeNull();
  });

  // The default test fetch throws, so a lookup of the user's keys would fail here.
  test("does not fall back to the signed-in user's API keys", () => {
    expect(
      resolvePerigonApiKey(requestWith({ Cookie: "session=abc" })),
    ).toBeNull();
  });
});
