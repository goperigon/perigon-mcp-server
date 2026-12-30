import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { useAuth } from "@/lib/auth-context";
import { createChatTransport } from "@/lib/chat-transport";
import {
  clearMessagesFromStorage,
  getDefaultMessage,
  loadMessagesFromStorage,
} from "@/lib/chat-storage";
import { useAutoScroll } from "@/hooks/use-auto-scroll";
import { useClipboard } from "@/hooks/use-clipboard";
import { useErrorToast } from "@/hooks/use-error-toast";
import { usePersistedMessages } from "@/hooks/use-persisted-messages";
import { ErrorToast } from "./chat/chat-alerts";
import { ChatInput } from "./chat/chat-input";
import { MessageList } from "./chat/message-list";
import { ToolSelectorDialog } from "./chat/tool-selector-dialog";
import { TOOL_COUNT } from "@/lib/mcp-tools";

export default function ChatPlayground() {
  const { user, isAuthenticated, isPerigonAuthenticated, checkPerigonAuth } =
    useAuth();

  const [initialMessages] = useState<UIMessage[]>(loadMessagesFromStorage);
  const [input, setInput] = useState("");
  /**
   * Empty Set = all tools active (default, no ?tool= param sent).
   * Non-empty Set = only those tool names are sent as ?tool=...
   */
  const [selectedTools, setSelectedTools] = useState<Set<string>>(
    () => new Set()
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const selectedToolNames =
    selectedTools.size > 0 ? [...selectedTools] : null;
  const selectedToolNamesRef = useRef<string[] | null>(selectedToolNames);
  selectedToolNamesRef.current = selectedToolNames;

  // Recompute on auth changes so a fresh chat instance is mounted.
  const chatId = `chat-${user?.id ?? "no-auth"}`;

  const checkPerigonAuthRef = useRef(checkPerigonAuth);
  checkPerigonAuthRef.current = checkPerigonAuth;

  const transport = useMemo(
    () =>
      createChatTransport({
        getSelectedTools: () => selectedToolNamesRef.current,
        onUnauthorized: () => void checkPerigonAuthRef.current(),
      }),
    []
  );

  const { messages, status, error, setMessages, sendMessage, regenerate } =
    useChat({
      id: chatId,
      transport,
      messages: initialMessages,
    });

  // A failed request, such as one without a valid session, can be sent again.
  const isIdle = status === "ready" || status === "error";

  const errorToast = useErrorToast({ error });
  const { copiedId, copy } = useClipboard();
  usePersistedMessages(messages);

  // Auto-regenerate when the user authenticates and the cached history ends
  // on a user message (interrupted prior session).
  useEffect(() => {
    const last = initialMessages[initialMessages.length - 1];
    if (isAuthenticated && last && last.role !== "assistant") {
      regenerate();
    }
  }, [isAuthenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollRef = useAutoScroll({
    trigger: { messages, status },
    resetTrigger: status === "submitted",
  });

  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = input.trim();
      if (!trimmed || !isIdle) return;

      sendMessage({ text: trimmed });
      setInput("");
    },
    [input, isIdle, sendMessage]
  );

  const handleClear = useCallback(() => {
    setMessages([getDefaultMessage()]);
    clearMessagesFromStorage();
  }, [setMessages]);

  const canSubmit =
    isIdle && input.trim().length > 0 && isPerigonAuthenticated;

  const activeToolCount =
    selectedTools.size === 0 ? TOOL_COUNT : selectedTools.size;

  return (
    <div className="fixed inset-0 top-12 flex flex-col bg-background">
      {errorToast.visible && errorToast.message && (
        <ErrorToast
          message={errorToast.message}
          onDismiss={errorToast.dismiss}
        />
      )}

      <MessageList
        messages={messages}
        isThinking={status === "submitted"}
        copiedId={copiedId}
        onCopy={copy}
        scrollRef={scrollRef}
      />

      <ChatInput
        value={input}
        onChange={setInput}
        onSubmit={handleSubmit}
        onClear={handleClear}
        disabled={!canSubmit}
        canSubmit={canSubmit}
        onSettingsOpen={() => setIsSettingsOpen(true)}
        activeToolCount={activeToolCount}
      />

      <ToolSelectorDialog
        open={isSettingsOpen}
        onOpenChange={setIsSettingsOpen}
        selectedTools={selectedTools}
        onSelectionChange={setSelectedTools}
      />
    </div>
  );
}
