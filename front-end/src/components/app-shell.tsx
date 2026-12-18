"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "./auth-context";
import { ConnectionProvider } from "./connection-context";
import { ConversationsProvider } from "./conversations-context";
import { Sidebar } from "./sidebar";
import { Spinner } from "./ui";

const PUBLIC_PATHS = ["/login"];

/**
 * Route guard and app chrome. Public pages (login) render bare; every other
 * route renders only once a user is signed in, so no data request fires
 * without a token.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, reason } = useAuth();
  const isPublic = PUBLIC_PATHS.includes(pathname);

  useEffect(() => {
    if (isPublic || loading || user) return;
    if (reason === "signed_out") {
      router.replace("/login");
      return;
    }
    const next = `${pathname}${window.location.search}`;
    router.replace(next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`);
  }, [isPublic, loading, user, reason, pathname, router]);

  if (isPublic) return <>{children}</>;

  if (loading || !user) {
    return (
      <div className="flex h-full items-center justify-center" aria-busy="true" aria-label="Loading">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  return (
    <ConnectionProvider>
      <ConversationsProvider>
        <div className="flex h-full">
          <Sidebar />
          <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>
        </div>
      </ConversationsProvider>
    </ConnectionProvider>
  );
}
