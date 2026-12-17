"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useConnection } from "@/components/connection-context";
import { buttonPrimary, ErrorNotice, PageHeader, Spinner } from "@/components/ui";
import { api, ApiError, errorMessage, type DiscoveryRun, type DiscoveryStep } from "@/lib/api";

const POLL_INTERVAL_MS = 1000;

export function DiscoveryView() {
  const { connection } = useConnection();
  const [run, setRun] = useState<DiscoveryRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const connected = connection?.status === "connected";
  const running = run?.status === "running";

  // Load the latest run once.
  useEffect(() => {
    let cancelled = false;
    api
      .getLatestRun()
      .then((latest) => {
        if (!cancelled) setRun(latest);
      })
      .catch((err) => {
        if (cancelled) return;
        if (!(err instanceof ApiError && err.status === 404)) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll every second while the current run is still running.
  useEffect(() => {
    if (!run || run.status !== "running") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const next = await api.getRun(run.id);
        if (cancelled) return;
        setRun(next);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        // Keep trying: the back-end may be briefly unavailable.
        setError(errorMessage(err));
        setRetryTick((tick) => tick + 1);
      }
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [run, retryTick]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const next = await api.startDiscovery();
      setRun(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Discovery"
        description="Fetch the product's documentation and captured evidence, then build the action catalog."
        actions={
          <button
            type="button"
            className={buttonPrimary}
            onClick={() => void start()}
            disabled={!connected || running || starting}
          >
            {(running || starting) && <Spinner className="h-3 w-3 border-zinc-500 border-t-white" />}
            {running ? "Running…" : "Run discovery"}
          </button>
        }
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-8 py-6">
        {connection && !connected && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Discovery needs a connected account.{" "}
            <Link href="/connect" className="font-medium underline">
              Connect a product
            </Link>{" "}
            first.
          </div>
        )}
        {error && <ErrorNotice>{error}</ErrorNotice>}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <Spinner /> Loading the latest run…
          </div>
        ) : !run ? (
          <div className="rounded-lg border border-dashed border-zinc-300 px-6 py-10 text-center text-sm text-zinc-500">
            No discovery run yet.
          </div>
        ) : (
          <RunDetails run={run} />
        )}
      </div>
    </>
  );
}

function RunDetails({ run }: { run: DiscoveryRun }) {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
        <span className="font-mono">{run.id}</span>
        <RunStatus status={run.status} />
        <span>Started {formatDate(run.startedAt)}</span>
        {run.finishedAt && <span>Finished {formatDate(run.finishedAt)}</span>}
      </div>

      <ol className="flex flex-col">
        {run.steps.map((step, index) => (
          <StepRow key={step.key} step={step} last={index === run.steps.length - 1} />
        ))}
      </ol>

      {run.status === "failed" && run.error && <ErrorNotice>{run.error}</ErrorNotice>}

      {run.status === "succeeded" && run.summary && (
        <div className="rounded-lg border border-zinc-200 p-5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Actions" value={run.summary.total} />
            <Stat label="Public" value={run.summary.public} />
            <Stat label="Private" value={run.summary.private} />
            <Stat label="Enabled" value={run.summary.enabled} />
          </div>
          <div className="mt-4 border-t border-zinc-200 pt-4">
            <Link href="/catalog" className="text-sm font-medium text-zinc-900 hover:underline">
              Open the catalog →
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}

function StepRow({ step, last }: { step: DiscoveryStep; last: boolean }) {
  return (
    <li className="flex gap-3">
      <div className="flex flex-col items-center">
        <StepIcon status={step.status} />
        {!last && <span className="w-px flex-1 bg-zinc-200" />}
      </div>
      <div className={`min-w-0 ${last ? "" : "pb-5"}`}>
        <p
          className={`text-sm ${
            step.status === "pending" ? "text-zinc-400" : step.status === "failed" ? "text-red-700" : "text-zinc-900"
          }`}
        >
          {step.label}
        </p>
        {step.detail && <p className="mt-0.5 text-xs text-zinc-500">{step.detail}</p>}
      </div>
    </li>
  );
}

function StepIcon({ status }: { status: DiscoveryStep["status"] }) {
  const base = "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold";
  switch (status) {
    case "running":
      return (
        <span className={base}>
          <Spinner className="h-4 w-4" />
        </span>
      );
    case "done":
      return <span className={`${base} bg-emerald-500 text-white`}>✓</span>;
    case "failed":
      return <span className={`${base} bg-red-500 text-white`}>✕</span>;
    default:
      return <span className={`${base} border-2 border-zinc-300 bg-white`} />;
  }
}

function RunStatus({ status }: { status: DiscoveryRun["status"] }) {
  const styles = {
    running: "bg-blue-100 text-blue-700",
    succeeded: "bg-emerald-100 text-emerald-700",
    failed: "bg-red-100 text-red-700",
  } as const;
  return (
    <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${styles[status] ?? "bg-zinc-100 text-zinc-600"}`}>
      {status}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-2xl font-semibold tabular-nums text-zinc-900">{value}</p>
      <p className="text-xs text-zinc-500">{label}</p>
    </div>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
