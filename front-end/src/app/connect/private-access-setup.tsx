"use client";

import { useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useConnection } from "@/components/connection-context";
import { Badge, buttonPrimary, buttonSecondary, ErrorNotice, inputClass, Spinner } from "@/components/ui";
import { api, errorMessage, type PrivateAccessGuide } from "@/lib/api";

type Browser = "chrome" | "firefox" | "safari";

const BROWSERS: { id: Browser; label: string }[] = [
  { id: "chrome", label: "Chrome, Edge, Brave, Arc" },
  { id: "firefox", label: "Firefox" },
  { id: "safari", label: "Safari" },
];

function detectBrowser(): Browser {
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)) return "safari";
  return "chrome";
}

function isMac() {
  return /Mac OS X|Macintosh/.test(navigator.userAgent);
}

const noSubscription = () => () => {};

/** The visitor's browser and OS, read on the client only (the server render assumes Chrome on a Mac). */
function usePlatform(): { browser: Browser; mac: boolean } {
  const key = useSyncExternalStore(noSubscription, () => `${detectBrowser()}|${isMac()}`, () => "chrome|true");
  const [browser, mac] = key.split("|");
  return { browser: browser as Browser, mac: mac === "true" };
}

/** Step-by-step setup of the credential that private actions use, one product fact at a time. */
export function PrivateAccessSetup() {
  const { connection, setConnection } = useConnection();
  const guide = connection?.privateAccessGuide;
  const configured = connection?.privateAccess === "configured";
  const [open, setOpen] = useState(!configured);
  const platform = usePlatform();
  const [picked, setBrowser] = useState<Browser | null>(null);
  const browser = picked ?? platform.browser;
  const mac = platform.mac;

  if (!guide) return null;

  const remove = async () => {
    setConnection(await api.clearPrivateAccess());
    setOpen(true);
  };

  return (
    <section className="rounded-lg border border-zinc-200">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
      >
        <span className="flex flex-col gap-1">
          <span className="flex items-center gap-3">
            <span className="text-sm font-semibold text-zinc-900">Private actions access</span>
            <Badge className={configured ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}>
              {configured ? "Configured" : "Not configured"}
            </Badge>
          </span>
          <span className="text-xs text-zinc-500">
            {configured && connection?.privateAccessUpdatedAt
              ? `${guide.credentialName} saved ${new Date(connection.privateAccessUpdatedAt).toLocaleString()}`
              : `Needed for ${guide.actions.length} private action${guide.actions.length === 1 ? "" : "s"}`}
          </span>
        </span>
        <span className="text-xs text-zinc-500">{open ? "Hide" : configured ? "Replace" : "Set up"}</span>
      </button>

      {open && (
        <div className="flex flex-col gap-5 border-t border-zinc-200 px-5 py-5">
          <Intro guide={guide} />

          <ol className="flex flex-col gap-4">
            <Step n={1} title="Sign in to Brevo and open Automations">
              <p>
                Use the browser where you are signed in to the same Brevo account you connected above.{" "}
                <a href={guide.openUrl} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline">
                  Open Automations ↗
                </a>
              </p>
            </Step>

            <Step n={2} title="Open the developer tools on that tab">
              <BrowserPicker value={browser} onChange={setBrowser} />
              <OpenDevTools browser={browser} mac={mac} />
            </Step>

            <Step n={3} title="Find the request that carries the login">
              <p>
                Reload the page ({mac ? <Kbd>⌘R</Kbd> : <Kbd>F5</Kbd>}) with the developer tools open. In the{" "}
                <strong>Filter</strong> box of the Network tab, type:
              </p>
              <CopyableCode value={guide.requestFilter} />
              <p>
                Click the request that appears. It goes to <Code>{guide.requestHost}</Code>.
              </p>
            </Step>

            <Step n={4} title={`Copy the ${guide.credentialName} value`}>
              <CopyCredential browser={browser} name={guide.credentialName} />
            </Step>

            <Step n={5} title="Paste it here and save">
              <CredentialForm guide={guide} configured={configured} onSaved={setConnection} />
            </Step>
          </ol>

          <Safety guide={guide} configured={configured} onRemove={remove} />
        </div>
      )}
    </section>
  );
}

function Intro({ guide }: { guide: PrivateAccessGuide }) {
  return (
    <div className="flex flex-col gap-2 text-sm text-zinc-600">
      <p>{guide.why}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500">Unlocks:</span>
        {guide.actions.map((action) => (
          <Badge key={action.id} className="bg-violet-100 text-violet-700">
            {action.name}
          </Badge>
        ))}
      </div>
      <p className="text-xs text-zinc-500">Takes about a minute. Everything else in Dictate works without it.</p>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm text-zinc-700">
        <h3 className="font-medium text-zinc-900">{title}</h3>
        {children}
      </div>
    </li>
  );
}

function BrowserPicker({ value, onChange }: { value: Browser; onChange: (browser: Browser) => void }) {
  return (
    <div role="tablist" aria-label="Browser" className="flex flex-wrap gap-1 rounded-md bg-zinc-100 p-1 text-xs">
      {BROWSERS.map((b) => (
        <button
          key={b.id}
          type="button"
          role="tab"
          aria-selected={value === b.id}
          onClick={() => onChange(b.id)}
          className={`rounded px-2.5 py-1 font-medium transition-colors ${
            value === b.id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"
          }`}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}

function OpenDevTools({ browser, mac }: { browser: Browser; mac: boolean }) {
  if (browser === "firefox") {
    return (
      <p>
        Press {mac ? <Kbd>⌥⌘E</Kbd> : <Kbd>Ctrl+Shift+E</Kbd>}. The developer tools open on the <strong>Network</strong> tab.
      </p>
    );
  }
  if (browser === "safari") {
    return (
      <>
        <p>
          The first time only: <strong>Safari → Settings → Advanced</strong>, tick <strong>Show features for web developers</strong>.
        </p>
        <p>
          Then press <Kbd>⌥⌘I</Kbd> and open the <strong>Network</strong> tab.
        </p>
      </>
    );
  }
  return (
    <p>
      Press {mac ? <Kbd>⌥⌘I</Kbd> : <Kbd>Ctrl+Shift+I</Kbd>} (or right-click the page → <strong>Inspect</strong>) and open
      the <strong>Network</strong> tab.
    </p>
  );
}

function CopyCredential({ browser, name }: { browser: Browser; name: string }) {
  const header = name.toLowerCase();
  if (browser === "firefox") {
    return (
      <p>
        In <strong>Headers</strong>, go to <strong>Request Headers</strong> and switch on <strong>Raw</strong>. Select the line that
        starts with <Code>{name}:</Code> and copy it. Copying the whole line is fine; Dictate removes the name.
      </p>
    );
  }
  if (browser === "safari") {
    return (
      <p>
        In <strong>Headers</strong>, find <strong>Request</strong> and the <Code>{name}</Code> row. Select its value and copy it.
      </p>
    );
  }
  return (
    <>
      <p>
        In <strong>Headers</strong>, scroll to <strong>Request Headers</strong> and find <Code>{header}</Code>. Right-click its value →{" "}
        <strong>Copy value</strong>.
      </p>
      <p className="text-xs text-zinc-500">
        If you only see “Provisional headers are shown”, the page loaded before the tools opened: reload and click the request
        again.
      </p>
    </>
  );
}

function CredentialForm({
  guide,
  configured,
  onSaved,
}: {
  guide: PrivateAccessGuide;
  configured: boolean;
  onSaved: (connection: Awaited<ReturnType<typeof api.setPrivateAccess>>) => void;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const hint = describe(value, guide.credentialName);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      onSaved(await api.setPrivateAccess(value));
      setValue("");
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-2">
      <label htmlFor="private-credential" className="sr-only">
        {guide.credentialName} value
      </label>
      <input
        id="private-credential"
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setSaved(false);
        }}
        placeholder={configured ? `Paste a new ${guide.credentialName} value to replace the saved one` : `Paste the ${guide.credentialName} value`}
        className={inputClass}
      />
      {hint && <p className={`text-xs ${hint.ok ? "text-zinc-500" : "text-amber-700"}`}>{hint.text}</p>}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {saved && (
        <p className="text-sm text-emerald-700">
          Saved. Start a new chat and ask for a private action, for example “Create a welcome workflow and leave it inactive”.
        </p>
      )}
      <div>
        <button type="submit" className={buttonPrimary} disabled={busy || !value.trim()}>
          {busy && <Spinner className="h-3 w-3 border-zinc-500 border-t-white" />}
          Save {guide.credentialName.toLowerCase()}
        </button>
      </div>
    </form>
  );
}

/** Feedback on what was pasted without ever showing the value. */
function describe(raw: string, name: string): { ok: boolean; text: string } | null {
  const value = raw.trim().replace(new RegExp(`^${name}\\s*:\\s*`, "i"), "");
  if (!value) return null;
  if (/^xkeysib-/i.test(value)) return { ok: false, text: "This looks like an API key. Copy the value from the browser request instead." };
  if (name.toLowerCase() !== "cookie") return { ok: true, text: `${value.length} characters pasted.` };
  const pairs = value.split(";").filter((part) => part.includes("="));
  if (!pairs.length) return { ok: false, text: "This does not look like a cookie: expected name=value pairs separated by semicolons." };
  return { ok: true, text: `Looks right: ${pairs.length} cookie${pairs.length === 1 ? "" : "s"} pasted. The value stays hidden.` };
}

function Safety({ guide, configured, onRemove }: { guide: PrivateAccessGuide; configured: boolean; onRemove: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await onRemove();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-md bg-zinc-50 p-4 text-xs text-zinc-600">
      <p className="font-medium text-zinc-800">How Dictate handles it</p>
      <ul className="flex list-disc flex-col gap-1 pl-4">
        <li>Encrypted and stored on the Dictate back-end only, like your API key.</li>
        <li>Never shown again, never sent to the AI model, never written to logs or the audit trail.</li>
        <li>Used only for the private actions listed above, and only when you ask for one in the chat.</li>
        <li>
          <strong>Revoke:</strong> {guide.revoke}
        </li>
        <li>
          <strong>Expiry:</strong> {guide.expiry}
        </li>
      </ul>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {configured && (
        <div>
          <button type="button" className={buttonSecondary} onClick={() => void remove()} disabled={busy}>
            {busy && <Spinner className="h-3 w-3" />}
            Remove saved {guide.credentialName.toLowerCase()}
          </button>
        </div>
      )}
    </div>
  );
}

function CopyableCode({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code className="rounded bg-zinc-100 px-2 py-1 font-mono text-xs text-zinc-900">{value}</code>
      <button
        type="button"
        className="text-xs font-medium text-blue-600 hover:underline"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs text-zinc-900">{children}</code>;
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-zinc-800 shadow-sm">{children}</kbd>
  );
}
