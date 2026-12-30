const PERIGON_API_KEY_HEADER = "X-Perigon-API-Key";

/**
 * Returns the Perigon credential sent in `X-Perigon-API-Key`: an API key, or
 * the short-lived access token the playgrounds send for a signed-in user.
 *
 * Returns `null` when there is none. A session cookie alone is not enough; the
 * caller is responsible for surfacing the appropriate HTTP error.
 */
export function resolvePerigonApiKey(request: Request): string | null {
  return request.headers.get(PERIGON_API_KEY_HEADER)?.trim() || null;
}
