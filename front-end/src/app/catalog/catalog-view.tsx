"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge, buttonSecondary, ErrorNotice, inputClass, PageHeader, Spinner } from "@/components/ui";
import {
  api,
  errorMessage,
  type Catalog,
  type CatalogAction,
  type Classification,
  type VerificationStatus,
} from "@/lib/api";

type ClassificationFilter = "all" | Classification;

const CLASSIFICATION_STYLES: Record<Classification, string> = {
  public: "bg-sky-100 text-sky-700",
  private: "bg-violet-100 text-violet-700",
  both: "bg-indigo-100 text-indigo-700",
};

const VERIFICATION_STYLES: Record<VerificationStatus, string> = {
  documented: "bg-zinc-100 text-zinc-700",
  observed: "bg-amber-100 text-amber-800",
  reproduced: "bg-emerald-100 text-emerald-700",
};

export function CatalogView() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [classification, setClassification] = useState<ClassificationFilter>("all");
  const [enabledOnly, setEnabledOnly] = useState(false);
  const [reproducedOnly, setReproducedOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // The export endpoint needs the bearer token, so a plain link cannot be used.
  async function exportJson() {
    setExporting(true);
    setExportError(null);
    try {
      const data = await api.exportCatalog();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${catalog?.product ?? "dictate"}-catalog.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    api
      .getCatalog()
      .then((data) => {
        if (!cancelled) setCatalog(data);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const actions = useMemo(() => catalog?.actions ?? [], [catalog]);

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = actions.filter((action) => {
      if (classification !== "all" && action.classification !== classification) return false;
      if (enabledOnly && !action.enabled) return false;
      if (reproducedOnly && action.verification?.status !== "reproduced") return false;
      if (!needle) return true;
      return [action.id, action.name, action.description, action.category, action.transport?.path]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
    const byCategory = new Map<string, CatalogAction[]>();
    for (const action of filtered) {
      const category = action.category || "Other";
      const list = byCategory.get(category) ?? [];
      list.push(action);
      byCategory.set(category, list);
    }
    return [...byCategory.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([category, items]) => ({
        category,
        items: items.sort((a, b) => a.name.localeCompare(b.name)),
      }));
  }, [actions, query, classification, enabledOnly, reproducedOnly]);

  const reproducedCount = actions.filter((action) => action.verification?.status === "reproduced").length;

  const visibleCount = groups.reduce((total, group) => total + group.items.length, 0);
  const selected = actions.find((action) => action.id === selectedId) ?? null;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Catalog"
        description={
          catalog?.generatedAt
            ? `${actions.length} actions for ${catalog.product}, generated ${new Date(catalog.generatedAt).toLocaleString()}. ${reproducedCount} reproduced by a fresh agent (make replay).`
            : "Typed business actions the agent can execute."
        }
        actions={
          <button type="button" onClick={exportJson} disabled={exporting} className={buttonSecondary}>
            {exporting && <Spinner className="h-3.5 w-3.5" />}
            Export JSON
          </button>
        }
      />

      {exportError && (
        <div className="px-8 pt-4">
          <ErrorNotice>{exportError}</ErrorNotice>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 px-8 py-6 text-sm text-zinc-500">
          <Spinner /> Loading catalog…
        </div>
      ) : error ? (
        <div className="px-8 py-6">
          <ErrorNotice>{error}</ErrorNotice>
        </div>
      ) : actions.length === 0 ? (
        <div className="px-8 py-6">
          <div className="rounded-lg border border-dashed border-zinc-300 px-6 py-10 text-center">
            <p className="text-sm font-medium text-zinc-700">The catalog is empty</p>
            <p className="mt-1 text-sm text-zinc-500">
              <Link href="/discovery" className="font-medium text-zinc-900 underline">
                Run discovery
              </Link>{" "}
              to build it.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="min-w-0 flex-1 overflow-y-auto">
            <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white px-8 py-3">
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search actions"
                className={`${inputClass} max-w-xs`}
              />
              <select
                value={classification}
                onChange={(event) => setClassification(event.target.value as ClassificationFilter)}
                className={`${inputClass} w-auto`}
                aria-label="Classification"
              >
                <option value="all">All classifications</option>
                <option value="public">Public</option>
                <option value="private">Private</option>
                <option value="both">Both</option>
              </select>
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <input
                  type="checkbox"
                  checked={enabledOnly}
                  onChange={(event) => setEnabledOnly(event.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300"
                />
                Enabled only
              </label>
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <input
                  type="checkbox"
                  checked={reproducedOnly}
                  onChange={(event) => setReproducedOnly(event.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300"
                />
                Reproduced by a fresh agent
              </label>
              <span className="ml-auto text-xs text-zinc-500">
                {visibleCount} of {actions.length}
              </span>
            </div>

            {groups.length === 0 ? (
              <p className="px-8 py-6 text-sm text-zinc-500">No actions match the filters.</p>
            ) : (
              groups.map((group) => (
                <section key={group.category}>
                  <h2 className="bg-zinc-50 px-8 py-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    {group.category} <span className="font-normal">({group.items.length})</span>
                  </h2>
                  <ul className="divide-y divide-zinc-100">
                    {group.items.map((action) => (
                      <ActionRow
                        key={action.id}
                        action={action}
                        selected={action.id === selectedId}
                        onSelect={() => setSelectedId(action.id === selectedId ? null : action.id)}
                      />
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>
          {selected && <ActionDetail action={selected} onClose={() => setSelectedId(null)} />}
        </div>
      )}
    </div>
  );
}

function ActionRow({
  action,
  selected,
  onSelect,
}: {
  action: CatalogAction;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-8 py-3 text-left transition-colors ${
          selected ? "bg-zinc-100" : "hover:bg-zinc-50"
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-sm font-medium ${action.enabled ? "text-zinc-900" : "text-zinc-400"}`}>
              {action.name}
            </span>
            <ClassificationBadge value={action.classification} />
            <VerificationBadge value={action.verification?.status} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
            <span className="font-mono">{action.id}</span>
            {action.transport && (
              <span className="font-mono">
                <span className="font-semibold text-zinc-700">{action.transport.method.toUpperCase()}</span>{" "}
                {action.transport.path}
              </span>
            )}
          </div>
        </div>
        <span className={`text-xs ${action.enabled ? "text-emerald-600" : "text-zinc-400"}`}>
          {action.enabled ? "Enabled" : "Disabled"}
        </span>
      </button>
    </li>
  );
}

function ActionDetail({ action, onClose }: { action: CatalogAction; onClose: () => void }) {
  return (
    <aside className="w-[28rem] shrink-0 overflow-y-auto border-l border-zinc-200 bg-white">
      <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-zinc-200 bg-white px-6 py-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-zinc-900">{action.name}</h2>
          <p className="truncate font-mono text-xs text-zinc-500">{action.id}</p>
        </div>
        <button type="button" onClick={onClose} className="text-sm text-zinc-500 hover:text-zinc-900" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="flex flex-col gap-5 px-6 py-5 text-sm">
        <div className="flex flex-wrap gap-2">
          <ClassificationBadge value={action.classification} />
          <VerificationBadge value={action.verification?.status} />
          <Badge className={action.enabled ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-500"}>
            {action.enabled ? "Enabled" : "Disabled"}
          </Badge>
        </div>

        {action.description && <p className="text-zinc-700">{action.description}</p>}

        {!action.enabled && action.disabledReason && (
          <Field label="Disabled reason">
            <span className="text-amber-700">{action.disabledReason}</span>
          </Field>
        )}

        <Field label="Category">{action.category}</Field>
        <Field label="Auth">
          <span className="font-mono">{action.auth?.type}</span>
        </Field>
        {action.transport && (
          <Field label="Transport">
            <span className="break-all font-mono text-xs">
              <span className="font-semibold">{action.transport.method.toUpperCase()}</span> {action.transport.baseUrl}
              {action.transport.path}
            </span>
          </Field>
        )}

        {action.sources?.length > 0 && (
          <Field label="Sources">
            <ul className="flex flex-col gap-1">
              {action.sources.map((source, index) => (
                <li key={`${source.kind}-${index}`} className="text-xs">
                  <span className="mr-2 rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-zinc-600">{source.kind}</span>
                  {isUrl(source.ref) ? (
                    <a href={source.ref} target="_blank" rel="noreferrer" className="break-all text-blue-600 hover:underline">
                      {source.ref}
                    </a>
                  ) : (
                    <span className="break-all font-mono text-zinc-700">{source.ref}</span>
                  )}
                </li>
              ))}
            </ul>
          </Field>
        )}

        {action.verification && (
          <Field label="Verification">
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              <dt className="text-zinc-500">Status</dt>
              <dd>
                <VerificationBadge value={action.verification.status} />
              </dd>
              {action.verification.evidence && (
                <>
                  <dt className="text-zinc-500">Evidence</dt>
                  <dd className="break-all font-mono text-zinc-700">{action.verification.evidence}</dd>
                </>
              )}
              {action.verification.verifiedAt && (
                <>
                  <dt className="text-zinc-500">Verified at</dt>
                  <dd className="text-zinc-700">{new Date(action.verification.verifiedAt).toLocaleString()}</dd>
                </>
              )}
              {action.verification.note && (
                <>
                  <dt className="text-zinc-500">Note</dt>
                  <dd className="text-zinc-700">{action.verification.note}</dd>
                </>
              )}
            </dl>
          </Field>
        )}

        <Field label="Input schema">
          <JsonBlock value={action.input} />
        </Field>
        <Field label="Output schema">
          {action.output ? <JsonBlock value={action.output} /> : <span className="text-zinc-400">Not documented</span>}
        </Field>
      </div>
    </aside>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</h3>
      <div className="text-zinc-900">{children}</div>
    </div>
  );
}

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-80 overflow-auto rounded-md bg-zinc-50 p-3 font-mono text-[11px] leading-relaxed text-zinc-700">
      {JSON.stringify(value ?? {}, null, 2)}
    </pre>
  );
}

function ClassificationBadge({ value }: { value: Classification }) {
  return <Badge className={CLASSIFICATION_STYLES[value] ?? "bg-zinc-100 text-zinc-600"}>{value}</Badge>;
}

function VerificationBadge({ value }: { value?: VerificationStatus }) {
  if (!value) return null;
  return <Badge className={VERIFICATION_STYLES[value] ?? "bg-zinc-100 text-zinc-600"}>{value}</Badge>;
}

function isUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}
