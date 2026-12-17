"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useConnection } from "@/components/connection-context";
import { buttonPrimary, buttonSecondary, ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError, errorMessage, type Message, type ToolCall } from "@/lib/api";

const STORAGE_KEY = "dictate.conversationId";

export function ChatView() {
  const { connection, loading: connectionLoading, error: connectionError } = useConnection();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Restore the last conversation from localStorage.
  useEffect(() => {
    const storedId = window.localStorage.getItem(STORAGE_KEY);
    if (!storedId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoadingHistory(false);
      return;
    }
    let cancelled = false;
    setConversationId(storedId);
    api
      .getConversation(storedId)
      .then((conversation) => {
        if (!cancelled) setMessages(conversation.messages ?? []);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          window.localStorage.removeItem(STORAGE_KEY);
          setConversationId(null);
        } else {
          setError(errorMessage(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const createConversation = useCallback(async (): Promise<string> => {
    const { id } = await api.createConversation();
    window.localStorage.setItem(STORAGE_KEY, id);
    setConversationId(id);
    return id;
  }, []);

  const startNewChat = useCallback(async () => {
    setError(null);
    setMessages([]);
    try {
      await createConversation();
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [createConversation]);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || sending) return;
      setError(null);
      setSending(true);
      const userMessage: Message = {
        role: "user",
        content,
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, userMessage]);
      setDraft("");
      try {
        const id = conversationId ?? (await createConversation());
        const { message } = await api.sendMessage(id, content);
        setMessages((current) => [...current, message]);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setSending(false);
      }
    },
    [conversationId, createConversation, sending],
  );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(draft);
    }
  };

  const notConnected = connection?.status === "missing";
  const suggestions = connection?.status === "connected" ? (connection.suggestions ?? []) : [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-4 border-b border-zinc-200 px-8 py-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Chat</h1>
          <p className="text-xs text-zinc-500">
            Ask the agent to run actions from your catalog.
            {conversationId && <span className="ml-2 font-mono text-zinc-400">{conversationId}</span>}
          </p>
        </div>
        <button type="button" className={buttonSecondary} onClick={() => void startNewChat()} disabled={sending}>
          New chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-6 px-8 py-6">
          {notConnected && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              No product is connected yet.{" "}
              <Link href="/connect" className="font-medium underline">
                Connect a product
              </Link>{" "}
              to let the agent run actions.
            </div>
          )}
          {connectionError && !connection && !connectionLoading && (
            <ErrorNotice>{connectionError}</ErrorNotice>
          )}

          {loadingHistory ? (
            <div className="flex items-center gap-2 text-sm text-zinc-500">
              <Spinner /> Loading conversation…
            </div>
          ) : messages.length === 0 ? (
            <EmptyState />
          ) : (
            messages.map((message, index) => <MessageBubble key={`${message.createdAt}-${index}`} message={message} />)
          )}

          {sending && (
            <div className="flex items-center gap-2 text-sm text-zinc-500">
              <Spinner /> Working… this can take up to a minute.
            </div>
          )}
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-zinc-200 bg-white">
        <div className="mx-auto max-w-3xl px-8 py-4">
          {suggestions.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void send(suggestion)}
                  disabled={sending}
                  className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={onSubmit} className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              rows={2}
              placeholder="Create a contact for Eduardo (eduardo@example.com) and add him to the Newsletter list."
              className="min-h-[44px] flex-1 resize-none rounded-md border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-200"
              disabled={sending}
            />
            <button type="submit" className={buttonPrimary} disabled={sending || !draft.trim()}>
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-lg border border-dashed border-zinc-300 px-6 py-10 text-center">
      <p className="text-sm font-medium text-zinc-700">Start a conversation</p>
      <p className="mt-1 text-sm text-zinc-500">
        Describe what you want done in plain language. The agent picks actions from the catalog and reports each step.
      </p>
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-zinc-900 px-4 py-2.5 text-sm text-white">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="markdown text-sm leading-relaxed text-zinc-800">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
      </div>
      {message.toolCalls && message.toolCalls.length > 0 && (
        <div className="flex flex-col divide-y divide-zinc-100 rounded-md border border-zinc-200">
          {message.toolCalls.map((call, index) => (
            <ToolCallRow key={`${call.actionId}-${index}`} call={call} />
          ))}
        </div>
      )}
    </div>
  );
}

function ToolCallRow({ call }: { call: ToolCall }) {
  const [open, setOpen] = useState(false);
  const ok = call.status === "success";

  return (
    <div className="px-3 py-2 text-xs">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-start gap-2 text-left"
        aria-expanded={open}
      >
        <span
          className={`mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
            ok ? "bg-emerald-500" : "bg-red-500"
          }`}
          aria-label={ok ? "Succeeded" : "Failed"}
        >
          {ok ? "✓" : "✕"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-mono text-zinc-900">{call.actionId}</span>
          {call.summary && <span className="ml-2 text-zinc-600">{call.summary}</span>}
          {call.error && <span className="mt-0.5 block text-red-600">{call.error}</span>}
        </span>
        <span className="shrink-0 text-zinc-400">{open ? "Hide input" : "Show input"}</span>
      </button>
      {open && (
        <pre className="mt-2 overflow-x-auto rounded bg-zinc-50 p-2 font-mono text-[11px] text-zinc-700">
          {JSON.stringify(call.input ?? {}, null, 2)}
        </pre>
      )}
    </div>
  );
}
