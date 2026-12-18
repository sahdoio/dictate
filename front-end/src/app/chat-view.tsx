"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useConnection } from "@/components/connection-context";
import { useConversations } from "@/components/conversations-context";
import { ErrorNotice, Spinner } from "@/components/ui";
import {
  api,
  ApiError,
  errorMessage,
  streamMessage,
  type CampaignDraft,
  type ChatArtifact,
  type CopyIssue,
  type Message,
  type ToolCall,
} from "@/lib/api";

const PROMOTION_EXAMPLE = "I have 40 pairs of sneakers in stock. I want to offer 20% off until Sunday.";
const SAVE_DRAFT_MESSAGE = "Looks good. Save it as a draft campaign.";

type ActiveAgent = { id: string; name: string };

/** The chat is the whole app: "/" is a new chat, "/?c=<id>" reopens one from the sidebar history. */
export function ChatView() {
  const { connection, loading: connectionLoading, error: connectionError } = useConnection();
  const { refresh: refreshHistory } = useConversations();
  const urlId = useSearchParams().get("c");
  const [conversationId, setConversationId] = useState<string | null>(urlId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [activeAgents, setActiveAgents] = useState<ActiveAgent[]>([]);
  const [liveSteps, setLiveSteps] = useState<ToolCall[]>([]);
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
  }, [messages, sending, liveSteps, error, loadingHistory, scrollToBottom]);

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
      setActiveAgents([]);
      setLiveSteps([]);
      const userMessage: Message = { role: "user", content, createdAt: new Date().toISOString() };
      stickToBottom.current = true;
      setMessages((current) => [...current, userMessage]);
      setDraft("");
      try {
        const id = conversationId ?? (await createConversation());
        const message = await streamMessage(id, content, (event) => {
          if (event.type === "agent") {
            setActiveAgents((current) =>
              event.status === "started"
                ? [...current, { id: event.agentId, name: event.agentName }]
                : current.filter((a) => a.id !== event.agentId),
            );
          } else if (event.type === "step") {
            setLiveSteps((current) => [...current, event.call]);
          }
        });
        setMessages((current) => [...current, message]);
        void refreshHistory();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setSending(false);
        setActiveAgents([]);
        setLiveSteps([]);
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

  const fillComposer = (text: string) => {
    setDraft(text);
    inputRef.current?.focus();
    // Put the caret at the end once the new text is rendered.
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(text.length, text.length));
  };

  const notConnected = connection?.status === "missing";
  const suggestions = connection?.status === "connected" ? (connection.suggestions ?? []) : [];
  const productName = connection?.integrationId ? capitalize(connection.integrationId) : "your product";
  const isEmpty = !loadingHistory && messages.length === 0 && !sending;
  const working = activeAgents.at(-1);
  const status = working
    ? working.id === "product_operator"
      ? `${working.name} is working in ${productName}…`
      : `${working.name} is thinking…`
    : "Campaign strategist is thinking…";

  // Only the latest draft can be saved, and only until a campaign has been saved after it.
  const latestDraftIndex = findLastIndex(messages, (m) => artifactsOf(m).some((a) => a.type === "campaign_draft"));
  const savedAfterDraft =
    latestDraftIndex >= 0 && messages.slice(latestDraftIndex).some((m) => artifactsOf(m).some((a) => a.type === "campaign_saved"));

  const notices = (
    <>
      {notConnected && (
        <SystemNotice>
          No product is connected yet.{" "}
          <Link href="/connect" className="font-medium underline">
            Connect a product
          </Link>{" "}
          to let the agents work.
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
      placeholder={isEmpty ? "Describe an offer, or ask for something in " + productName : "Message"}
    />
  );

  // A new chat: what Dictate does, two ways in, and the composer in the middle of the screen.
  if (isEmpty) {
    return (
      <div className="chat-wallpaper flex h-full min-h-0 flex-col items-center justify-center overflow-y-auto bg-[#f4f3f8] px-4 py-8">
        <div className="flex w-full max-w-2xl flex-col gap-5">
          <div className="text-center">
            <h1 className="text-2xl font-semibold text-zinc-900 sm:text-3xl">Turn an offer into a campaign draft</h1>
            <p className="mx-auto mt-2 max-w-lg text-sm text-zinc-500">
              Your campaign strategist writes and checks the email. The {productName} operator saves it as a draft. Nothing is ever sent.
            </p>
          </div>
          <div className="flex flex-col">{notices}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <EntryCard
              icon={<MegaphoneIcon />}
              title="Create a promotion"
              text="Describe an offer. Get a reviewed email with subject, copy and a call to action."
              onClick={() => fillComposer(PROMOTION_EXAMPLE)}
            />
            <EntryCard
              icon={<BoltIcon />}
              title={`Run an action in ${productName}`}
              text="Contacts, lists, campaign drafts and workflows, straight from your catalog."
              onClick={() => fillComposer("")}
            />
          </div>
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
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f4f3f8]">
      <header className="flex shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-4 py-2.5 sm:px-6">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white">
          <MegaphoneIcon />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold leading-tight text-zinc-900">Campaign strategist</h1>
          <p className={`truncate text-xs leading-tight ${sending ? "text-violet-600" : "text-zinc-500"}`}>
            {sending ? status : `with the ${productName} operator · drafts campaigns and runs actions`}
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
                  draftActions={
                    index === latestDraftIndex && !savedAfterDraft
                      ? {
                          disabled: sending,
                          onSave: () => void send(SAVE_DRAFT_MESSAGE),
                          onChange: () => fillComposer("Change the draft: "),
                        }
                      : undefined
                  }
                />
              ))
            )}

            {sending && <WorkingBubble status={status} steps={liveSteps} />}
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

function EntryCard({ icon, title, text, onClick }: { icon: ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-start gap-3 rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-zinc-200/70 transition hover:-translate-y-px hover:shadow-md hover:ring-violet-200"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 group-hover:bg-violet-100">
        {icon}
      </span>
      <span>
        <span className="block text-sm font-semibold text-zinc-900">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500">{text}</span>
      </span>
    </button>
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

function SystemNotice({ children }: { children: ReactNode }) {
  return (
    <div className="my-1 self-center rounded-lg bg-amber-50 px-3 py-1.5 text-center text-xs text-amber-800 shadow-sm">
      {children}
    </div>
  );
}

/** Shown while a turn runs: who is working right now, and the steps finished so far. */
function WorkingBubble({ status, steps }: { status: string; steps: ToolCall[] }) {
  return (
    <div className="mt-2 flex justify-start" aria-live="polite">
      <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3 py-2.5 shadow-sm sm:max-w-[75%]">
        <div className="flex items-center gap-2 text-sm text-violet-700">
          <span className="flex items-center gap-1" aria-hidden>
            <span className="typing-dot" />
            <span className="typing-dot [animation-delay:150ms]" />
            <span className="typing-dot [animation-delay:300ms]" />
          </span>
          {status}
        </div>
        {steps.length > 0 && (
          <div className="mt-2">
            <StepGroups steps={steps} />
          </div>
        )}
      </div>
    </div>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

type DraftActions = { disabled: boolean; onSave: () => void; onChange: () => void };

function MessageBubble({ message, first, draftActions }: { message: Message; first: boolean; draftActions?: DraftActions }) {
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

  const steps = message.toolCalls ?? [];
  const artifacts = artifactsOf(message);

  return (
    <div className={`flex justify-start ${first ? "mt-2" : ""}`}>
      <div
        className={`max-w-[92%] rounded-2xl bg-white px-3 pb-1.5 pt-2 text-zinc-900 shadow-sm sm:max-w-[80%] ${
          first ? "rounded-tl-sm" : ""
        }`}
      >
        <div className="markdown text-[15px] leading-snug">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
        </div>
        {artifacts.map((artifact, index) =>
          artifact.type === "campaign_draft" ? (
            <DraftCard
              key={index}
              draft={artifact.draft}
              issues={artifact.issues}
              actions={index === lastDraftIn(artifacts) ? draftActions : undefined}
            />
          ) : (
            <SavedCampaignCard key={index} artifact={artifact} />
          ),
        )}
        {steps.length > 0 && <StepsDisclosure steps={steps} />}
        <div className="mt-1 text-right text-[11px] leading-none text-zinc-400">{time}</div>
      </div>
    </div>
  );
}

/** The email as the recipient will roughly see it, with the copy checks and what to do next. */
function DraftCard({ draft, issues, actions }: { draft: CampaignDraft; issues: CopyIssue[]; actions?: DraftActions }) {
  const warnings = issues.filter((i) => i.level === "warning");
  return (
    <div className="mt-2 overflow-hidden rounded-xl ring-1 ring-zinc-200">
      <div className="flex items-center justify-between gap-2 bg-violet-50 px-3 py-2 text-xs">
        <span className="font-semibold uppercase tracking-wide text-violet-700">Campaign draft</span>
        <span className="truncate text-zinc-500">
          {draft.name}
          {draft.targetListName ? ` · to ${draft.targetListName}` : ""}
        </span>
      </div>
      <div className="border-b border-zinc-100 px-4 py-3">
        {draft.senderEmail && (
          <p className="mb-1 truncate text-xs text-zinc-500">
            From <span className="font-medium text-zinc-700">{draft.senderName}</span> &lt;{draft.senderEmail}&gt;
          </p>
        )}
        <p className="text-[15px] font-semibold text-zinc-900">{draft.subject}</p>
        <p className="mt-0.5 text-xs text-zinc-500">{draft.previewText}</p>
      </div>
      <div className="space-y-2.5 px-4 py-3 text-sm leading-relaxed text-zinc-700">
        {draft.body
          .split(/\n\s*\n/)
          .filter((p) => p.trim())
          .map((paragraph, index) => (
            <p key={index} className="whitespace-pre-line">
              {paragraph.trim()}
            </p>
          ))}
        <div className="pt-1">
          <a
            href={draft.ctaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-90"
          >
            {draft.ctaText}
          </a>
          <p className="mt-1 truncate text-[11px] text-zinc-400">{draft.ctaUrl}</p>
        </div>
      </div>
      <div className="border-t border-zinc-100 bg-zinc-50 px-3 py-2 text-xs">
        {warnings.length === 0 ? (
          <p className="text-emerald-700">✓ Copy checked: subject length, preview text, call to action and link.</p>
        ) : (
          <ul className="space-y-0.5 text-amber-700">
            {warnings.map((w, index) => (
              <li key={index}>⚠ {w.message}</li>
            ))}
          </ul>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-100 px-3 py-2">
          <button
            type="button"
            onClick={actions.onChange}
            disabled={actions.disabled}
            className="rounded-full px-3 py-1.5 text-xs font-medium text-zinc-700 ring-1 ring-zinc-200 transition hover:bg-zinc-50 disabled:opacity-50"
          >
            Ask for changes
          </button>
          <button
            type="button"
            onClick={actions.onSave}
            disabled={actions.disabled}
            className="rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
          >
            Save as draft
          </button>
        </div>
      )}
    </div>
  );
}

function SavedCampaignCard({ artifact }: { artifact: Extract<ChatArtifact, { type: "campaign_saved" }> }) {
  return (
    <div className="mt-2 flex items-start gap-3 rounded-xl bg-emerald-50 px-3 py-2.5 ring-1 ring-emerald-200">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white">✓</span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-emerald-900">Saved as a draft campaign</p>
        <p className="truncate text-xs text-emerald-800">
          #{artifact.campaignId}
          {artifact.name ? ` · ${artifact.name}` : ""}
          {" · status Draft · not sent"}
        </p>
        {artifact.subject && <p className="truncate text-xs text-emerald-700">Subject: {artifact.subject}</p>}
      </div>
      {artifact.openUrl && (
        <a
          href={artifact.openUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
        >
          Open campaigns
        </a>
      )}
    </div>
  );
}

/** The steps of a finished turn, folded by default so the answer stays in front. */
function StepsDisclosure({ steps }: { steps: ToolCall[] }) {
  const [open, setOpen] = useState(false);
  const failed = steps.filter((s) => s.status === "error").length;
  const agents = [...new Set(steps.map((s) => s.agentName).filter(Boolean))];
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-800"
      >
        <span className={`transition-transform ${open ? "rotate-90" : ""}`}>›</span>
        {steps.length} step{steps.length === 1 ? "" : "s"}
        {failed > 0 && <span className="text-red-600">· {failed} failed</span>}
        {agents.length > 0 && <span className="text-zinc-400">· {agents.join(", ")}</span>}
      </button>
      {open && (
        <div className="mt-1.5">
          <StepGroups steps={steps} />
        </div>
      )}
    </div>
  );
}

/** Steps grouped by the agent that ran them, in order. */
function StepGroups({ steps }: { steps: ToolCall[] }) {
  const groups: { agent: string; steps: ToolCall[] }[] = [];
  for (const step of steps) {
    const agent = step.agentName ?? "Agent";
    const last = groups.at(-1);
    if (last && last.agent === agent) last.steps.push(step);
    else groups.push({ agent, steps: [step] });
  }
  return (
    <div className="flex flex-col gap-2">
      {groups.map((group, index) => (
        <div key={index}>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">{group.agent}</p>
          <div className="flex flex-col gap-1">
            {group.steps.map((call, i) => (
              <ToolCallRow key={`${call.actionId}-${i}`} call={call} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ToolCallRow({ call }: { call: ToolCall }) {
  const [open, setOpen] = useState(false);
  const ok = call.status === "success";

  return (
    <div className={`rounded-lg px-2.5 py-1.5 text-xs ${ok ? "bg-emerald-50" : "bg-red-50"}`}>
      <button type="button" onClick={() => setOpen((value) => !value)} className="flex w-full items-start gap-2 text-left" aria-expanded={open}>
        <span
          className={`mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
            ok ? "bg-emerald-500" : "bg-red-500"
          }`}
          aria-label={ok ? "Succeeded" : "Failed"}
        >
          {ok ? "✓" : "✕"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="text-zinc-800">{call.summary || call.actionId}</span>
          <span className="ml-2 font-mono text-[10px] text-zinc-400">{call.actionId}</span>
          {call.error && <span className="mt-0.5 block text-red-600">{call.error}</span>}
        </span>
        <span className="shrink-0 text-zinc-400">{open ? "Hide input" : "Show input"}</span>
      </button>
      {open && (
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded bg-white/80 p-2 font-mono text-[11px] text-zinc-700">
          {JSON.stringify(call.input ?? {}, null, 2)}
        </pre>
      )}
    </div>
  );
}

function artifactsOf(message: Message): ChatArtifact[] {
  return (message.toolCalls ?? []).flatMap((call) => (call.artifact ? [call.artifact] : []));
}

function lastDraftIn(artifacts: ChatArtifact[]): number {
  return findLastIndex(artifacts, (a) => a.type === "campaign_draft");
}

function findLastIndex<T>(items: T[], predicate: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i -= 1) if (predicate(items[i])) return i;
  return -1;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 translate-x-px" fill="currentColor" aria-hidden="true">
      <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.2 15 12 3.4 13.8z" />
    </svg>
  );
}

function MegaphoneIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BoltIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M13 2 4 14h7l-1 8 9-12h-7z" strokeLinecap="round" strokeLinejoin="round" />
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
