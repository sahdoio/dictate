// Types and fetch helpers mirroring docs/api.md.

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api"
).replace(/\/+$/, "");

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
  suggestions?: string[];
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

export type ToolCall = {
  actionId: string;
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
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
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

  if (!response.ok) {
    const payload = (data ?? {}) as { message?: unknown; code?: unknown };
    const message = Array.isArray(payload.message)
      ? payload.message.join(", ")
      : typeof payload.message === "string"
        ? payload.message
        : `Request failed with status ${response.status}.`;
    throw new ApiError(
      message,
      response.status,
      typeof payload.code === "string" ? payload.code : undefined,
    );
  }

  return data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Unexpected error.";
}

export const api = {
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

  startDiscovery: () => apiFetch<DiscoveryRun>("/discovery/runs", { method: "POST" }),
  getLatestRun: () => apiFetch<DiscoveryRun>("/discovery/runs/latest"),
  getRun: (id: string) => apiFetch<DiscoveryRun>(`/discovery/runs/${encodeURIComponent(id)}`),

  getCatalog: () => apiFetch<Catalog>("/catalog"),
  catalogExportUrl: `${API_URL}/catalog/export`,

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
