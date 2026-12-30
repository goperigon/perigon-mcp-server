const JWT_SEGMENT_COUNT = 3;

/**
 * True for JWTs (three base64url segments): MCP OAuth access tokens, and the
 * short-lived tokens the Perigon app sends in place of an API key.
 */
export function looksLikeMcpAccessToken(token: string): boolean {
  return token.split(".").length === JWT_SEGMENT_COUNT;
}

/** Returns JWT `exp` in milliseconds, or null when absent or unparsable. */
export function mcpAccessTokenExpiryMs(token: string): number | null {
  if (!looksLikeMcpAccessToken(token)) {
    return null;
  }

  try {
    const payloadSegment = token.split(".")[1];
    if (!payloadSegment) return null;
    const padded = payloadSegment.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof json.exp === "number" ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Introspection cache TTL for bearer credentials. API keys may reuse cached
 * introspection briefly. JWTs are not cached, so expiry, revocation and scope
 * changes are visible on the next request.
 */
export function introspectionCacheTtlMs(
  bearerToken: string,
  maxTtlMs: number,
): number {
  if (looksLikeMcpAccessToken(bearerToken)) {
    return 0;
  }

  return maxTtlMs;
}
