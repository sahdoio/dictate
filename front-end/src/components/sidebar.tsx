"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConnection } from "./connection-context";
import { Logo } from "./logo";

const NAV = [
  { href: "/", label: "Chat" },
  { href: "/connect", label: "Connect" },
  { href: "/discovery", label: "Discovery" },
  { href: "/catalog", label: "Catalog" },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50">
      <div className="px-5 py-5">
        <Link href="/" aria-label="Dictate home">
          <Logo size={30} />
        </Link>
        <p className="mt-2 text-xs text-zinc-500">Say it. Your tools do it.</p>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 px-3">
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-md px-3 py-2 text-sm transition-colors ${
                active
                  ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-zinc-200 px-5 py-4">
        <ConnectionBadge />
      </div>
    </aside>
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

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
