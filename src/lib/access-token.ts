/**
 * Access tokens for the requests the playground makes as the signed-in user.
 *
 * A token is read-only, lasts 15 minutes, and is sent in place of an API key.
 * It is kept in memory only and must never be stored or shown.
 */

const ACCESS_TOKEN_PATH = "/v1/access-token";
const PERIGON_API_KEY_HEADER = "X-Perigon-API-Key";

/** Tokens are replaced this long before they expire, so slow requests don't outlive them. */
const REFRESH_MARGIN_MS = 60_000;

const SESSION_ENDED_MESSAGE =
  "Your Perigon session has ended. Sign in again to continue.";

interface AccessToken {
  token: string;
  expiresAt: string;
}

/** The signed-in user has no access. The message is meant for the user. */
export class AccessTokenError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AccessTokenError";
  }
}

let current: AccessToken | null = null;
let pending: Promise<AccessToken> | null = null;

function isFresh(token: AccessToken): boolean {
  return new Date(token.expiresAt).getTime() - Date.now() > REFRESH_MARGIN_MS;
}

function errorMessageFor(status: number): string {
  if (status === 401) return SESSION_ENDED_MESSAGE;
  if (status === 403) {
    return "In-app access is turned off for your organization. Contact Perigon support.";
  }
  return "Could not connect to your Perigon account. Try again in a moment.";
}

async function fetchToken(): Promise<AccessToken> {
  const response = await fetch(ACCESS_TOKEN_PATH, {
    method: "POST",
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new AccessTokenError(
      errorMessageFor(response.status),
      response.status,
    );
  }
  return (await response.json()) as AccessToken;
}

/**
 * Concurrent callers share one request. A token that arrives after
 * `clearAccessToken` belongs to the previous session and is not kept.
 */
function requestToken(): Promise<AccessToken> {
  if (pending) return pending;

  const request = fetchToken()
    .then((token) => {
      if (pending === request) current = token;
      return token;
    })
    .finally(() => {
      if (pending === request) pending = null;
    });
  pending = request;
  return request;
}

async function getAccessToken(): Promise<string> {
  const token = current && isFresh(current) ? current : await requestToken();
  return token.token;
}

/** Forgets a token the server rejected, unless another caller already replaced it. */
function discardToken(token: string): void {
  if (current?.token === token) current = null;
}

/** Call when the user's session ends. */
export function clearAccessToken(): void {
  current = null;
  pending = null;
}

/**
 * `fetch` as the signed-in user. A rejected token is replaced once, which
 * covers tokens that were revoked early. Throws `AccessTokenError` when the
 * user has no access, so callers never see a 401 response.
 */
export async function fetchWithAccessToken(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const send = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set(PERIGON_API_KEY_HEADER, token);
    return fetch(input, { ...init, headers });
  };

  const token = await getAccessToken();
  const response = await send(token);
  if (response.status !== 401) return response;

  await response.body?.cancel();
  discardToken(token);
  const retried = await send(await getAccessToken());
  if (retried.status === 401) {
    throw new AccessTokenError(SESSION_ENDED_MESSAGE, 401);
  }
  return retried;
}

export function isSessionEnded(error: unknown): boolean {
  return error instanceof AccessTokenError && error.status === 401;
}

/** Earlier versions stored the ID of the API key the user had selected. */
export function removeLegacyKeyStorage(): void {
  try {
    localStorage.removeItem("perigon-selected-key");
  } catch (error) {
    console.warn("Failed to remove the stored API key selection:", error);
  }
}
