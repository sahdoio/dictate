"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useConnection } from "@/components/connection-context";
import { useConversations } from "@/components/conversations-context";
import { ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError, errorMessage, type Message, type ToolCall } from "@/lib/api";

/** The chat is the whole app: "/" is a new chat, "/?c=<id>" reopens one from the sidebar history. */
export function ChatView() {
  const { connection, loading: connectionLoading, error: connectionError } = useConnection();
  const { refresh: refreshHistory } = useConversations();
  const urlId = useSearchParams().get("c");
  const [conversationId, setConversationId] = useState<string | null>(urlId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(urlId !== null);
  const [error, setError] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickToBottom = useRef(true);

  // The sidebar changed the URL (New chat or a past chat): show that conversation instead.
  // Compare with the last URL seen, not the current chat: the URL of a chat this view just
  // created catches up later, and that update must not clear its messages.
  const [seenUrlId, setSeenUrlId] = useState(urlId);
  if (urlId !== seenUrlId) {
    setSeenUrlId(urlId);
    if (urlId !== conversationId) {
      setConversationId(urlId);
      setMessages([]);
      setError(null);
      setDraft("");
      setLoadingHistory(urlId !== null);
    }
  }

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  // Follow new messages only while the reader is at the bottom, like a messenger.
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickToBottom.current = near;
    setAtBottom(near);
  };

  // Grow the composer with its content, up to max-h-36.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  // Load the messages of the conversation in the URL.
  useEffect(() => {
    if (!loadingHistory || !conversationId) return;
    let cancelled = false;
    api
      .getConversation(conversationId)
      .then((conversation) => {
        if (!cancelled) setMessages(conversation.messages ?? []);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError && err.status === 404 ? "This conversation no longer exists." : errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, loadingHistory]);

  useEffect(() => {
    if (stickToBottom.current) scrollToBottom(loadingHistory ? "auto" : "smooth");
  }, [messages, sending, error, loadingHistory, scrollToBottom]);

  const createConversation = useCallback(async (): Promise<string> => {
    const { id } = await api.createConversation();
    // Set the id before the URL, so the URL change it causes is recognised as this chat.
    setConversationId(id);
    window.history.replaceState(null, "", `/?c=${encodeURIComponent(id)}`);
    return id;
  }, []);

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
      stickToBottom.current = true;
      setMessages((current) => [...current, userMessage]);
      setDraft("");
      try {
        const id = conversationId ?? (await createConversation());
        const { message } = await api.sendMessage(id, content);
        setMessages((current) => [...current, message]);
        void refreshHistory();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setSending(false);
        inputRef.current?.focus();
      }
    },
    [conversationId, createConversation, refreshHistory, sending],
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
  const productName = connection?.integrationId ? capitalize(connection.integrationId) : "your product";
  const isEmpty = !loadingHistory && messages.length === 0 && !sending;

  const notices = (
    <>
      {notConnected && (
        <SystemNotice>
          No product is connected yet.{" "}
          <Link href="/connect" className="font-medium underline">
            Connect a product
          </Link>{" "}
          to let the agent run actions.
        </SystemNotice>
      )}
      {connectionError && !connection && !connectionLoading && <ErrorNotice>{connectionError}</ErrorNotice>}
      {error && <div className="my-1 self-center rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700 shadow-sm">{error}</div>}
    </>
  );

  const composer = (
    <Composer
      inputRef={inputRef}
      draft={draft}
      setDraft={setDraft}
      sending={sending}
      onSubmit={onSubmit}
      onKeyDown={onKeyDown}
      placeholder={isEmpty ? `Ask Dictate to do something in ${productName}` : "Message"}
    />
  );

  // A new chat: the question and the composer sit in the middle of the screen.
  if (isEmpty) {
    return (
      <div className="chat-wallpaper flex h-full min-h-0 flex-col items-center justify-center bg-[#f4f3f8] px-4">
        <div className="flex w-full max-w-2xl flex-col gap-4">
          <h1 className="text-center text-2xl font-semibold text-zinc-900 sm:text-3xl">
            What should we do in {productName}?
          </h1>
          <div className="flex flex-col">{notices}</div>
          {composer}
          {suggestions.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void send(suggestion)}
                  disabled={sending}
                  className="rounded-full bg-white px-3.5 py-1.5 text-xs text-zinc-700 shadow-sm transition-colors hover:bg-violet-50 hover:text-violet-800 disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          <p className="text-center text-xs text-zinc-500">
            The agent picks actions from your catalog and reports each step. Campaigns are only saved as drafts.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f4f3f8]">
      <header className="flex shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-4 py-2.5 sm:px-6">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-sm font-semibold text-white">
          D
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold leading-tight text-zinc-900">Dictate agent</h1>
          <p className={`truncate text-xs leading-tight ${sending ? "text-violet-600" : "text-zinc-500"}`}>
            {sending ? "working on it…" : "runs actions from your catalog"}
          </p>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} onScroll={onScroll} className="chat-wallpaper h-full overflow-y-auto overscroll-contain">
          <div className="mx-auto flex max-w-3xl flex-col gap-1.5 px-3 py-4 sm:px-6">
            {loadingHistory ? (
              <SystemNotice>
                <span className="inline-flex items-center gap-2">
                  <Spinner className="h-3 w-3" /> Loading conversation…
                </span>
              </SystemNotice>
            ) : (
              messages.map((message, index) => (
                <MessageBubble
                  key={`${message.createdAt}-${index}`}
                  message={message}
                  first={index === 0 || messages[index - 1].role !== message.role}
                />
              ))
            )}

            {sending && <TypingBubble />}
            {notices}
          </div>
        </div>

        {!atBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            aria-label="Scroll to the latest message"
            className="absolute bottom-3 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white text-zinc-600 shadow-md transition hover:text-zinc-900"
          >
            <ChevronDownIcon />
          </button>
        )}
      </div>

      <div className="shrink-0 bg-[#f0f2f5] px-3 pb-3 pt-2 sm:px-6">
        <div className="mx-auto max-w-3xl">{composer}</div>
      </div>
    </div>
  );
}

function Composer({
  inputRef,
  draft,
  setDraft,
  sending,
  onSubmit,
  onKeyDown,
  placeholder,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  setDraft: (value: string) => void;
  sending: boolean;
  onSubmit: (event: FormEvent) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder: string;
}) {
  return (
    <div>
      <form onSubmit={onSubmit} className="flex items-end gap-2">
        <div className="flex min-h-[44px] flex-1 items-center rounded-3xl bg-white px-4 shadow-sm ring-1 ring-zinc-200/70">
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            autoFocus
            placeholder={placeholder}
            aria-label="Message"
            className="max-h-36 w-full resize-none bg-transparent py-2.5 text-[15px] leading-6 text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label="Send"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow-sm transition hover:opacity-90 disabled:from-zinc-300 disabled:to-zinc-300"
        >
          <SendIcon />
        </button>
      </form>
      <p className="mt-1.5 hidden text-center text-[11px] text-zinc-400 sm:block">Enter to send · Shift+Enter for a new line</p>
    </div>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function SystemNotice({ children }: { children: ReactNode }) {
  return (
    <div className="my-1 self-center rounded-lg bg-amber-50 px-3 py-1.5 text-center text-xs text-amber-800 shadow-sm">
      {children}
    </div>
  );
}

function TypingBubble() {
  return (
    <div className="mt-2 flex justify-start" aria-label="The agent is working">
      <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">
        <span className="typing-dot" />
        <span className="typing-dot [animation-delay:150ms]" />
        <span className="typing-dot [animation-delay:300ms]" />
      </div>
    </div>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function MessageBubble({ message, first }: { message: Message; first: boolean }) {
  const time = formatTime(message.createdAt);

  if (message.role === "user") {
    return (
      <div className={`flex justify-end ${first ? "mt-2" : ""}`}>
        <div
          className={`max-w-[85%] rounded-2xl bg-[#ece8ff] px-3 pb-1.5 pt-2 text-[15px] leading-snug text-zinc-900 shadow-sm sm:max-w-[75%] ${
            first ? "rounded-tr-sm" : ""
          }`}
        >
          <span className="whitespace-pre-wrap break-words">{message.content}</span>
          <span className="float-right ml-3 mt-2 translate-y-0.5 text-[11px] leading-none text-zinc-500">
            {time} <span className="text-violet-500">✓✓</span>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex justify-start ${first ? "mt-2" : ""}`}>
      <div
        className={`max-w-[85%] rounded-2xl bg-white px-3 pb-1.5 pt-2 text-zinc-900 shadow-sm sm:max-w-[75%] ${
          first ? "rounded-tl-sm" : ""
        }`}
      >
        <div className="markdown text-[15px] leading-snug">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
        </div>
        {message.toolCalls && message.toolCalls.length > 0 && (
          <div className="mt-2 flex flex-col gap-1">
            {message.toolCalls.map((call, index) => (
              <ToolCallRow key={`${call.actionId}-${index}`} call={call} />
            ))}
          </div>
        )}
        <div className="mt-1 text-right text-[11px] leading-none text-zinc-400">{time}</div>
      </div>
    </div>
  );
}

function ToolCallRow({ call }: { call: ToolCall }) {
  const [open, setOpen] = useState(false);
  const ok = call.status === "success";

  return (
    <div className={`rounded-lg px-2.5 py-1.5 text-xs ${ok ? "bg-emerald-50" : "bg-red-50"}`}>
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
          {call.kind && call.kind !== "action" && (
            <span className="mr-1.5 rounded bg-white/80 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-zinc-500">
              {call.kind === "agent" ? "agent" : "tool"}
            </span>
          )}
          <span className="font-mono text-zinc-900">{call.actionId}</span>
          {call.summary && <span className="ml-2 text-zinc-600">{call.summary}</span>}
          {call.error && <span className="mt-0.5 block text-red-600">{call.error}</span>}
        </span>
        <span className="shrink-0 text-zinc-400">{open ? "Hide input" : "Show input"}</span>
      </button>
      {open && (
        <pre className="mt-2 overflow-x-auto rounded bg-white/80 p-2 font-mono text-[11px] text-zinc-700">
          {JSON.stringify(call.input ?? {}, null, 2)}
        </pre>
      )}
    </div>
  );
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 translate-x-px" fill="currentColor" aria-hidden="true">
      <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.2 15 12 3.4 13.8z" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
