"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type ConversationSummary } from "@/lib/api";

type ConversationsState = {
  conversations: ConversationSummary[];
  loading: boolean;
  refresh: () => Promise<void>;
};

const ConversationsContext = createContext<ConversationsState | null>(null);

/** The sidebar history, shared so the chat can refresh it after each message. */
export function ConversationsProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setConversations(await api.listConversations());
    } catch {
      // The history is a convenience: keep the last list if the request fails.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial load of the history, the same way ConnectionProvider loads the connection.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ conversations, loading, refresh }), [conversations, loading, refresh]);
  return <ConversationsContext.Provider value={value}>{children}</ConversationsContext.Provider>;
}

export function useConversations(): ConversationsState {
  const value = useContext(ConversationsContext);
  if (!value) throw new Error("useConversations must be used inside ConversationsProvider");
  return value;
}
