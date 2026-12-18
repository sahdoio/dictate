// Types and fetch helpers mirroring docs/api.md.

import { clearSession, getToken, UNAUTHORIZED_EVENT, type User } from "./session";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001/api"
).replace(/\/+$/, "");

// ---------- Authentication ----------

export type { User } from "./session";

export type LoginResponse = { accessToken: string; user: User };

// ---------- Integrations ----------

export type AuthMethodType = "api_key" | "oauth" | "mcp" | (string & {});

export type AuthMethod = {
  type: AuthMethodType;
  label: string;
  implemented: boolean;
  instructions: string;
  docsUrl: string;
};

export type Integration = {
  id: string;
  name: string;
  domains: string[];
  authMethods: AuthMethod[];
};

export type ResolveResponse = { integration: Integration };

// ---------- Connection ----------

export type Connection = {
  status: "connected" | "missing";
  integrationId?: string;
  account?: { email?: string; companyName?: string };
  privateAccess?: "configured" | "missing";
  privateAccessUpdatedAt?: string;
  privateAccessGuide?: PrivateAccessGuide;
  suggestions?: string[];
};

export type PrivateAccessGuide = {
  credentialName: string;
  openUrl: string;
  requestHost: string;
  requestFilter: string;
  why: string;
  revoke: string;
  expiry: string;
  actions: { id: string; name: string }[];
};

// ---------- Discovery ----------

export type StepStatus = "pending" | "running" | "done" | "failed";

export type DiscoveryStep = {
  key: string;
  label: string;
  status: StepStatus;
  detail?: string | null;
};

export type DiscoverySummary = {
  total: number;
  public: number;
  private: number;
  enabled: number;
};

export type DiscoveryRun = {
  id: string;
  status: "running" | "succeeded" | "failed";
  startedAt: string;
  finishedAt: string | null;
  steps: DiscoveryStep[];
  summary?: DiscoverySummary | null;
  error?: string | null;
};

// ---------- Catalog ----------

export type Classification = "public" | "private" | "both";
export type VerificationStatus = "documented" | "observed" | "reproduced";

export type CatalogAction = {
  id: string;
  product: string;
  name: string;
  description: string;
  category: string;
  classification: Classification;
  auth: { type: "api_key" | "session" };
  input: object;
  output: object | null;
  transport: { method: string; baseUrl: string; path: string };
  sources: { kind: "openapi" | "docs" | "ui_capture"; ref: string }[];
  verification: {
    status: VerificationStatus;
    evidence?: string;
    verifiedAt?: string;
    note?: string;
  };
  enabled: boolean;
  disabledReason?: string;
};

export type Catalog = {
  product: string;
  generatedAt: string | null;
  actions: CatalogAction[];
};

// ---------- Chat ----------

export type CampaignDraft = {
  name: string;
  offerSummary?: string;
  subject: string;
  previewText: string;
  body: string;
  ctaText: string;
  ctaUrl: string;
  targetListName?: string;
  senderName?: string;
  senderEmail?: string;
};

export type CopyIssue = { level: "error" | "warning"; field: string; message: string };

export type ChatArtifact =
  | { type: "campaign_draft"; draft: CampaignDraft; issues: CopyIssue[] }
  | { type: "campaign_saved"; campaignId: string; name?: string; subject?: string; openUrl?: string };

/** What the API streams while a turn runs, then the stored message last. */
export type ChatStreamEvent =
  | { type: "agent"; agentId: string; agentName: string; status: "started" | "finished" }
  | { type: "step"; call: ToolCall }
  | { type: "message"; message: Message };

export type ToolCall = {
  actionId: string;
  /** Catalog action, business tool or delegated agent; missing on older messages (catalog actions). */
  kind?: "action" | "business" | "agent";
  /** The agent that made the call, and its display name. */
  agentId?: string;
  agentName?: string;
  /** Id of the resource the action created or returned. */
  resultId?: string;
  /** Structured content drawn as a card. */
  artifact?: ChatArtifact;
  status: "success" | "error";
  input: object;
  summary: string;
  error?: string;
};

export type Message = {
  role: "user" | "assistant";
  content: string;
  toolCalls?: ToolCall[];
  createdAt: string;
};

export type Conversation = { id: string; messages: Message[] };

/** One line of the sidebar history. */
export type ConversationSummary = { id: string; title: string; updatedAt: string };

// ---------- Fetch helper ----------

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
};

export async function apiFetch<T>(
  path: string,
  { method = "GET", body, signal }: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      `Cannot reach the Dictate API at ${API_URL}. Is the back-end running?`,
      0,
      "network_error",
    );
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) throw toApiError(response, data, path);
  return data as T;
}

/** Builds the ApiError for a failed response, and drops the session on a 401. */
function toApiError(response: Response, data: unknown, path: string): ApiError {
  if (response.status === 401 && path !== "/auth/login") {
    // The token is missing, invalid or expired: drop the session and let the
    // AuthProvider send the user back to the login page.
    clearSession();
    if (typeof window !== "undefined") window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  const payload = (data ?? {}) as { message?: unknown; code?: unknown };
  const message = Array.isArray(payload.message)
    ? payload.message.join(", ")
    : typeof payload.message === "string"
      ? payload.message
      : `Request failed with status ${response.status}.`;
  return new ApiError(message, response.status, typeof payload.code === "string" ? payload.code : undefined);
}

/**
 * Sends a message and reads the turn as it is streamed (one JSON object per line): agent activity
 * and steps go to onEvent as they arrive, and the stored assistant message is returned at the end.
 */
export async function streamMessage(
  conversationId: string,
  message: string,
  onEvent: (event: ChatStreamEvent) => void,
): Promise<Message> {
  const path = `/chat/conversations/${encodeURIComponent(conversationId)}/messages/stream`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { method: "POST", headers, body: JSON.stringify({ message }), cache: "no-store" });
  } catch {
    throw new ApiError(`Cannot reach the Dictate API at ${API_URL}. Is the back-end running?`, 0, "network_error");
  }
  if (!response.ok || !response.body) {
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    throw toApiError(response, data, path);
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let final: Message | null = null;
  const handle = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as ChatStreamEvent;
    if (event.type === "message") final = event.message;
    onEvent(event);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach(handle);
  }
  handle(buffer);
  if (!final) throw new ApiError("The answer was cut off before it finished. Try again.", 0, "stream_incomplete");
  return final;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Unexpected error.";
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<LoginResponse>("/auth/login", { method: "POST", body: { email, password } }),
  me: () => apiFetch<{ user: User }>("/auth/me"),

  resolveIntegration: (url: string) =>
    apiFetch<ResolveResponse>(`/integrations/resolve?url=${encodeURIComponent(url)}`),

  getConnection: () => apiFetch<Connection>("/connection"),
  connect: (integrationId: string, apiKey: string) =>
    apiFetch<Connection>("/connection", {
      method: "POST",
      body: { integrationId, apiKey },
    }),
  disconnect: () => apiFetch<Connection>("/connection", { method: "DELETE" }),
  setPrivateAccess: (credential: string) =>
    apiFetch<Connection>("/connection/private-access", {
      method: "POST",
      body: { credential },
    }),
  clearPrivateAccess: () => apiFetch<Connection>("/connection/private-access", { method: "DELETE" }),

  startDiscovery: () => apiFetch<DiscoveryRun>("/discovery/runs", { method: "POST" }),
  getLatestRun: () => apiFetch<DiscoveryRun>("/discovery/runs/latest"),
  getRun: (id: string) => apiFetch<DiscoveryRun>(`/discovery/runs/${encodeURIComponent(id)}`),

  getCatalog: () => apiFetch<Catalog>("/catalog"),
  exportCatalog: () => apiFetch<unknown>("/catalog/export"),

  listConversations: () => apiFetch<ConversationSummary[]>("/chat/conversations"),
  createConversation: () =>
    apiFetch<{ id: string }>("/chat/conversations", { method: "POST" }),
  getConversation: (id: string) =>
    apiFetch<Conversation>(`/chat/conversations/${encodeURIComponent(id)}`),
  sendMessage: (id: string, message: string) =>
    apiFetch<{ message: Message }>(
      `/chat/conversations/${encodeURIComponent(id)}/messages`,
      { method: "POST", body: { message } },
    ),
};
