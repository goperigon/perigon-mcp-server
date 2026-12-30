import { DefaultChatTransport, type UIMessage } from "ai";
import { fetchWithAccessToken, isSessionEnded } from "./access-token";

const CHAT_API_PATH = "/v1/api/chat";

interface CreateChatTransportArgs {
  /**
   * Explicit list of tool names to activate. `null` (or omitting) means all
   * tools are active — no `?tool=` parameter is appended to the request URL.
   */
  selectedTools?: string[] | null;
  /**
   * Optional getter used when the transport instance is long-lived. The AI SDK's
   * `useChat` keeps the original transport unless the chat id changes, so this
   * lets each request read the latest tool selection without recreating chat
   * state.
   */
  getSelectedTools?: () => string[] | null;
  /** Called when the user's session has ended so the caller can ask them to sign in. */
  onUnauthorized: () => void;
}

/**
 * Builds a `DefaultChatTransport` configured for the Cerebro chat endpoint.
 *
 *   - Every request carries the signed-in user's current access token.
 *   - When `selectedTools` is non-null/non-empty, the tool names are appended
 *     as `?tool=name1,name2` so the backend filters accordingly.
 */
export function createChatTransport({
  selectedTools,
  getSelectedTools,
  onUnauthorized,
}: CreateChatTransportArgs): DefaultChatTransport<UIMessage> {
  return new DefaultChatTransport({
    api: CHAT_API_PATH,
    fetch: async (input, init) => {
      const tools = getSelectedTools ? getSelectedTools() : selectedTools;
      try {
        return await fetchWithAccessToken(resolveChatApi(input, tools), init);
      } catch (error) {
        if (isSessionEnded(error)) onUnauthorized();
        throw error;
      }
    },
  });
}

export function buildChatApiPath(selectedTools?: string[] | null): string {
  if (!selectedTools || selectedTools.length === 0) return CHAT_API_PATH;
  const query = selectedTools.map(encodeURIComponent).join(",");
  return `${CHAT_API_PATH}?tool=${query}`;
}

function resolveChatApi(input: RequestInfo | URL, selectedTools?: string[] | null) {
  if (typeof input !== "string" || !input.startsWith(CHAT_API_PATH)) {
    return input;
  }
  return buildChatApiPath(selectedTools);
}
