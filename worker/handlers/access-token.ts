import { handleError } from "../lib/handle-error";
import { DEFAULT_PERIGON_API_URL } from "../lib/mcp-env";
import { PERIGON_MCP_USER_AGENT } from "../lib/user-agent";

const ACCESS_TOKEN_URL = `${DEFAULT_PERIGON_API_URL}/v1/apiKeys/access-token`;

interface AccessTokenResponse {
  token?: unknown;
  expiresAt?: unknown;
}

/**
 * Exchanges the user's Perigon session cookie for a short-lived, read-only
 * access token, which the playground sends in place of an API key.
 *
 * Like the other session-cookie routes, this one is not CORS-enabled (see
 * `lib/cors.ts`), so pages on other origins cannot read the token.
 */
export async function handleAccessToken(
  request: Request,
  _env: Env
): Promise<Response> {
  if (request.method !== "POST") {
    return handleError("Method not allowed", 405);
  }

  try {
    const response = await fetch(ACCESS_TOKEN_URL, {
      method: "POST",
      headers: {
        Cookie: request.headers.get("Cookie") || "",
        "User-Agent": PERIGON_MCP_USER_AGENT,
        Accept: "application/json",
      },
    });

    if (response.status === 401) {
      return handleError("Authentication required", 401);
    }
    if (response.status === 403) {
      return handleError(
        "In-app access is turned off for this organization",
        403
      );
    }
    if (!response.ok) {
      console.error(`Access token request failed: ${response.status}`);
      return handleError("Failed to get an access token", 502);
    }

    const { token, expiresAt } = (await response.json()) as AccessTokenResponse;
    if (typeof token !== "string" || typeof expiresAt !== "string") {
      console.error("Access token response has an unexpected shape");
      return handleError("Failed to get an access token", 502);
    }

    return Response.json(
      { token, expiresAt },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Error getting an access token:", error);
    return handleError("Failed to get an access token", 502);
  }
}
