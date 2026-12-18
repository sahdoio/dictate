"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

/** The local account `make db-seed` creates (SEED_USER_* in .env). Shown so a reviewer can sign in at once. */
const DEMO_EMAIL = "demo@dictate.dev";
const DEMO_PASSWORD = "dictate-demo-2026";
import { useAuth } from "@/components/auth-context";
import { GitHubIcon, REPOSITORY_URL } from "@/components/github";
import { LogoMark } from "@/components/logo";
import { Spinner } from "@/components/ui";
import { ApiError, errorMessage } from "@/lib/api";
import { safeNextPath } from "@/lib/session";

// Read on demand instead of useSearchParams so the page keeps a static shell.
function nextPath(): string {
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}

const fieldClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 shadow-sm placeholder:text-zinc-400 transition focus:border-violet-500 focus:outline-none focus:ring-4 focus:ring-violet-500/15";

export function LoginView() {
  const router = useRouter();
  const { user, loading, reason, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A signed-in user has nothing to do here.
  useEffect(() => {
    if (!loading && user) router.replace(nextPath());
  }, [loading, user, router]);

  async function signIn(withEmail: string, withPassword: string) {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await login(withEmail.trim(), withPassword);
      router.replace(nextPath());
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === "network_error"
          ? "Cannot reach the Dictate API. Make sure the back-end is running and try again."
          : errorMessage(err),
      );
      setSubmitting(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void signIn(email, password);
  }

  function signInWithDemo() {
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    void signIn(DEMO_EMAIL, DEMO_PASSWORD);
  }

  const checkingSession = loading || Boolean(user);

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-zinc-50 px-4 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full bg-gradient-to-br from-indigo-500/25 via-violet-500/20 to-fuchsia-500/25 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-48 right-[-10%] h-[360px] w-[480px] rounded-full bg-gradient-to-tr from-fuchsia-500/15 to-indigo-500/10 blur-3xl"
      />

      <div className="relative w-full max-w-sm">
        <div className="rounded-2xl border border-zinc-200/80 bg-white/90 px-8 py-10 shadow-xl shadow-violet-500/10 backdrop-blur">
          <div className="flex flex-col items-center text-center">
            <LogoMark size={64} className="drop-shadow-md" />
            <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-zinc-900">
              Welcome to Dictate
            </h1>
            <p className="mt-2 text-sm text-zinc-500">
              Sign in to discover your tools&apos; actions and run them from a chat.
            </p>
          </div>

          {checkingSession ? (
            <div className="mt-10 flex justify-center" aria-busy="true" aria-label="Loading">
              <Spinner className="h-5 w-5" />
            </div>
          ) : (
            <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
              {reason === "expired" && !error && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
                  Your session has ended. Please sign in again.
                </p>
              )}

              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-sm font-medium text-zinc-700">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@company.com"
                  className={fieldClass}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="password" className="block text-sm font-medium text-zinc-700">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  className={fieldClass}
                />
              </div>

              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !email.trim() || !password}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-violet-500/25 transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100"
              >
                {submitting && (
                  <span
                    aria-hidden
                    className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                )}
                {submitting ? "Signing in…" : "Sign in"}
              </button>

              <div className="flex items-center gap-3 text-xs text-zinc-400" aria-hidden>
                <span className="h-px flex-1 bg-zinc-200" />
                or
                <span className="h-px flex-1 bg-zinc-200" />
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={signInWithDemo}
                  disabled={submitting}
                  className="w-full rounded-lg border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm font-medium text-violet-700 transition hover:border-violet-300 hover:bg-violet-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Sign in with the demo account
                </button>
                <p className="text-center text-xs text-zinc-500">
                  <span className="select-all font-mono text-zinc-700">{DEMO_EMAIL}</span>
                  <span className="mx-1.5 text-zinc-300">·</span>
                  <span className="select-all font-mono text-zinc-700">{DEMO_PASSWORD}</span>
                </p>
              </div>
            </form>
          )}
        </div>

        <a
          href={REPOSITORY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 flex items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white/70 px-4 py-2.5 text-sm font-medium text-zinc-700 shadow-sm backdrop-blur transition hover:border-violet-300 hover:text-violet-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-500/20"
        >
          <GitHubIcon className="h-4 w-4" />
          View the source on GitHub
        </a>

      </div>
    </div>
  );
}
