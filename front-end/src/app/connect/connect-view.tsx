"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useConnection } from "@/components/connection-context";
import {
  Badge,
  buttonPrimary,
  buttonSecondary,
  ErrorNotice,
  inputClass,
  PageHeader,
  Spinner,
} from "@/components/ui";
import { api, errorMessage, type AuthMethod, type Integration } from "@/lib/api";

export function ConnectView() {
  const { connection, loading, error: connectionError, refresh } = useConnection();
  const connected = connection?.status === "connected";

  return (
    <>
      <PageHeader
        title="Connect a product"
        description="Enter the product URL, pick an authentication method and connect your account."
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-8 py-6">
        {loading && !connection ? (
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <Spinner /> Checking connection…
          </div>
        ) : connectionError && !connection ? (
          <ErrorNotice>
            {connectionError}{" "}
            <button type="button" className="font-medium underline" onClick={() => void refresh()}>
              Retry
            </button>
          </ErrorNotice>
        ) : connected ? (
          <ConnectedCard />
        ) : (
          <ConnectFlow />
        )}
        {connected && <PrivateAccessSection />}
      </div>
    </>
  );
}

function ConnectedCard() {
  const { connection, setConnection } = useConnection();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      setConnection(await api.disconnect());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Connected{connection?.integrationId ? ` to ${connection.integrationId}` : ""}
            </h2>
          </div>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-zinc-500">Account</dt>
            <dd className="text-zinc-900">{connection?.account?.email ?? "Unknown"}</dd>
            {connection?.account?.companyName && (
              <>
                <dt className="text-zinc-500">Company</dt>
                <dd className="text-zinc-900">{connection.account.companyName}</dd>
              </>
            )}
          </dl>
        </div>
        <button type="button" className={buttonSecondary} onClick={() => void disconnect()} disabled={busy}>
          {busy && <Spinner className="h-3 w-3" />}
          Disconnect
        </button>
      </div>
      {error && (
        <div className="mt-4">
          <ErrorNotice>{error}</ErrorNotice>
        </div>
      )}
      <div className="mt-4 border-t border-emerald-200 pt-4">
        <Link href="/discovery" className="text-sm font-medium text-zinc-900 hover:underline">
          Run discovery →
        </Link>
      </div>
    </section>
  );
}

function ConnectFlow() {
  const [url, setUrl] = useState("");
  const [resolving, setResolving] = useState(false);
  const [integration, setIntegration] = useState<Integration | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resolve = async (event: FormEvent) => {
    event.preventDefault();
    const target = url.trim() || "https://app.brevo.com";
    setResolving(true);
    setError(null);
    setIntegration(null);
    setSelected(null);
    try {
      const { integration: found } = await api.resolveIntegration(target);
      setIntegration(found);
      const firstImplemented = found.authMethods.find((method) => method.implemented);
      setSelected(firstImplemented?.type ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setResolving(false);
    }
  };

  const selectedMethod = integration?.authMethods.find((method) => method.type === selected);

  return (
    <>
      <section>
        <form onSubmit={resolve} className="flex flex-col gap-2">
          <label htmlFor="product-url" className="text-sm font-medium text-zinc-700">
            Product URL
          </label>
          <div className="flex gap-2">
            <input
              id="product-url"
              type="text"
              inputMode="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://app.brevo.com"
              className={inputClass}
            />
            <button type="submit" className={buttonPrimary} disabled={resolving}>
              {resolving && <Spinner className="h-3 w-3 border-zinc-500 border-t-white" />}
              Detect
            </button>
          </div>
        </form>
        {error && (
          <div className="mt-3">
            <ErrorNotice>{error}</ErrorNotice>
          </div>
        )}
      </section>

      {integration && (
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">{integration.name}</h2>
            <p className="text-sm text-zinc-500">Choose how Dictate should authenticate.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {integration.authMethods.map((method) => (
              <AuthMethodCard
                key={method.type}
                method={method}
                selected={method.type === selected}
                onSelect={() => setSelected(method.type)}
              />
            ))}
          </div>
          {selectedMethod?.type === "api_key" && (
            <ApiKeyForm integrationId={integration.id} method={selectedMethod} />
          )}
        </section>
      )}
    </>
  );
}

function AuthMethodCard({
  method,
  selected,
  onSelect,
}: {
  method: AuthMethod;
  selected: boolean;
  onSelect: () => void;
}) {
  if (!method.implemented) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-zinc-500">{method.label}</span>
          <Badge className="bg-zinc-200 text-zinc-600">Coming soon</Badge>
        </div>
        {method.instructions && <p className="text-xs text-zinc-500">{method.instructions}</p>}
        {method.docsUrl && <DocsLink href={method.docsUrl} />}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex flex-col gap-1 rounded-lg border p-4 text-left text-sm transition-colors ${
        selected ? "border-zinc-900 ring-1 ring-zinc-900" : "border-zinc-200 hover:border-zinc-400"
      }`}
    >
      <span className="font-medium text-zinc-900">{method.label}</span>
      <span className="text-xs text-zinc-500">Available</span>
    </button>
  );
}

function ApiKeyForm({ integrationId, method }: { integrationId: string; method: AuthMethod }) {
  const { setConnection } = useConnection();
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async (event: FormEvent) => {
    event.preventDefault();
    if (!apiKey.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.connect(integrationId, apiKey.trim());
      setApiKey("");
      setConnection(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={connect} className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-5">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">{method.label}</h3>
        <p className="mt-1 text-sm text-zinc-600">{method.instructions}</p>
        {method.docsUrl && (
          <div className="mt-1">
            <DocsLink href={method.docsUrl} />
          </div>
        )}
      </div>
      <label htmlFor="api-key" className="sr-only">
        API key
      </label>
      <input
        id="api-key"
        type="password"
        autoComplete="off"
        value={apiKey}
        onChange={(event) => setApiKey(event.target.value)}
        placeholder="Paste your API key"
        className={inputClass}
      />
      <p className="text-xs text-zinc-500">
        The key is validated and stored by the Dictate back-end. It is never shown again or sent to the AI model.
      </p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div>
        <button type="submit" className={buttonPrimary} disabled={busy || !apiKey.trim()}>
          {busy && <Spinner className="h-3 w-3 border-zinc-500 border-t-white" />}
          Connect
        </button>
      </div>
    </form>
  );
}

function PrivateAccessSection() {
  const { connection, setConnection } = useConnection();
  const [open, setOpen] = useState(false);
  const [credential, setCredential] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const configured = connection?.privateAccess === "configured";

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!credential.trim()) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      setConnection(await api.setPrivateAccess(credential.trim()));
      setCredential("");
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-zinc-200">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
      >
        <span className="flex items-center gap-3">
          <span className="text-sm font-semibold text-zinc-900">Private actions access</span>
          <Badge className={configured ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-600"}>
            {configured ? "Configured" : "Not configured"}
          </Badge>
        </span>
        <span className="text-xs text-zinc-500">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <form onSubmit={save} className="flex flex-col gap-3 border-t border-zinc-200 px-5 py-4">
          <p className="text-sm text-zinc-600">
            Optional. Required only for private actions that are not available in Brevo&apos;s public API. See the
            README for how to obtain it.
          </p>
          <label htmlFor="private-credential" className="sr-only">
            Private access credential
          </label>
          <input
            id="private-credential"
            type="password"
            autoComplete="off"
            value={credential}
            onChange={(event) => setCredential(event.target.value)}
            placeholder={configured ? "Replace the stored credential" : "Paste the credential"}
            className={inputClass}
          />
          {error && <ErrorNotice>{error}</ErrorNotice>}
          {saved && <p className="text-sm text-emerald-700">Private access saved.</p>}
          <div>
            <button type="submit" className={buttonSecondary} disabled={busy || !credential.trim()}>
              {busy && <Spinner className="h-3 w-3" />}
              Save
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function DocsLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-xs font-medium text-blue-600 hover:underline">
      Documentation ↗
    </a>
  );
}
