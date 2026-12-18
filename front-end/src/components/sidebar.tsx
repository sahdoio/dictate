"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useAuth } from "./auth-context";
import { useConnection } from "./connection-context";
import { useConversations } from "./conversations-context";
import { GitHubIcon, REPOSITORY_URL } from "./github";
import { Logo } from "./logo";

/** Setup screens. The chat is the app itself, so it is not a menu item. */
const WORKSPACE = [
  { href: "/connect", label: "Connect" },
  { href: "/discovery", label: "Discovery" },
  { href: "/catalog", label: "Catalog" },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50">
      <div className="px-5 pb-3 pt-5">
        <Link href="/" aria-label="Dictate home">
          <Logo size={30} />
        </Link>
      </div>

      <div className="px-3">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-100"
        >
          <PencilIcon />
          New chat
        </Link>
      </div>

      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        <p className="px-6 pb-1 text-xs font-medium text-zinc-400">Chats</p>
        <div className="min-h-0 flex-1 overflow-y-auto px-3">
          <Suspense fallback={null}>
            <ChatHistory />
          </Suspense>
        </div>
      </div>

      <nav className="border-t border-zinc-200 px-3 py-3">
        <p className="px-3 pb-1 text-xs font-medium text-zinc-400">Workspace</p>
        {WORKSPACE.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`block rounded-md px-3 py-1.5 text-sm transition-colors ${
                active
                  ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
        <a
          href={REPOSITORY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
        >
          <GitHubIcon className="h-4 w-4" />
          GitHub repository
        </a>
      </nav>
      <div className="border-t border-zinc-200 px-5 py-4">
        <ConnectionBadge />
      </div>
      <UserCard />
    </aside>
  );
}

function ChatHistory() {
  const pathname = usePathname();
  const params = useSearchParams();
  const activeId = pathname === "/" ? params.get("c") : null;
  const { conversations, loading } = useConversations();

  if (loading) return null;
  if (conversations.length === 0) {
    return <p className="px-3 py-2 text-xs text-zinc-400">Your chats will show up here.</p>;
  }

  return (
    <ul className="flex flex-col gap-0.5">
      {conversations.map((conversation) => (
        <li key={conversation.id}>
          <Link
            href={`/?c=${encodeURIComponent(conversation.id)}`}
            title={conversation.title}
            className={`block truncate rounded-md px-3 py-1.5 text-sm transition-colors ${
              conversation.id === activeId
                ? "bg-zinc-200/70 font-medium text-zinc-900"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            }`}
          >
            {conversation.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ConnectionBadge() {
  const { connection, loading, error } = useConnection();

  let dot = "bg-zinc-300";
  let label = "Checking…";
  let detail: string | undefined;

  if (!loading || connection || error) {
    if (error && !connection) {
      dot = "bg-red-500";
      label = "API unreachable";
    } else if (connection?.status === "connected") {
      dot = "bg-emerald-500";
      label = `Connected${connection.integrationId ? ` to ${capitalize(connection.integrationId)}` : ""}`;
      detail = connection.account?.email ?? connection.account?.companyName;
    } else {
      dot = "bg-amber-400";
      label = "Not connected";
    }
  }

  return (
    <Link href="/connect" className="flex items-start gap-2 text-xs">
      <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${dot}`} />
      <span className="min-w-0">
        <span className="block font-medium text-zinc-700">{label}</span>
        {detail && <span className="block truncate text-zinc-500">{detail}</span>}
      </span>
    </Link>
  );
}

function UserCard() {
  const { user, logout } = useAuth();
  if (!user) return null;
  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();

  return (
    <div className="border-t border-zinc-200 px-3 py-3">
      <div className="flex items-center gap-2.5 px-2">
        <span
          aria-hidden
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-xs font-semibold text-white"
        >
          {initial}
        </span>
        <span className="min-w-0 text-xs">
          <span className="block truncate font-medium text-zinc-800">{user.name}</span>
          <span className="block truncate text-zinc-500">{user.email}</span>
        </span>
      </div>
      <button
        type="button"
        onClick={logout}
        className="mt-2 w-full rounded-md px-3 py-1.5 text-left text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
      >
        Sign out
      </button>
    </div>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
