# Back-end HTTP API

Base URL: `http://localhost:4001/api` (front-end reads it from `NEXT_PUBLIC_API_URL`).
All bodies are JSON. Errors are `{ "message": string, "code"?: string }` with a 4xx/5xx status.
No endpoint ever returns a credential.

## Authentication

Every endpoint except `GET /health` and `POST /auth/login` requires `Authorization: Bearer <accessToken>`.
A missing, invalid or expired token returns `401 { message }`.

- `POST /auth/login` body `{ "email": "...", "password": "..." }` → `200 { "accessToken": "jwt", "user": { "id", "email", "name" } }`, or `401 { message: "Invalid email or password." }`.
- `GET /auth/me` → `{ "user": { "id", "email", "name" } }`.

Tokens expire after 12 hours. Sign-up and password reset are out of scope for the MVP; a default user is created by the seeder (see `docs/authentication.md`).

## Integrations

### `GET /integrations/resolve?url=<product url>`

```json
{
  "integration": {
    "id": "brevo",
    "name": "Brevo",
    "domains": ["brevo.com", "app.brevo.com"],
    "authMethods": [
      { "type": "api_key", "label": "API key", "implemented": true,
        "instructions": "In Brevo, open Settings → SMTP & API → API keys, click Generate a new API key and paste it here.",
        "docsUrl": "https://developers.brevo.com/docs/authentication-schemes" },
      { "type": "oauth", "label": "OAuth 2.0", "implemented": false, "instructions": "...", "docsUrl": "..." },
      { "type": "mcp", "label": "Official MCP server", "implemented": false, "instructions": "...", "docsUrl": "..." }
    ]
  }
}
```

`404 { message }` when no integration matches the domain.

## Connection (single demo user)

Shape returned by all connection endpoints:

```json
{
  "status": "connected" | "missing",
  "integrationId": "brevo",
  "account": { "email": "owner@example.com", "companyName": "Acme" },
  "privateAccess": "configured" | "missing",
  "suggestions": ["Create a contact", "Create a draft campaign", "List my campaigns"]
}
```

- `GET /connection`
- `POST /connection` body `{ "integrationId": "brevo", "apiKey": "..." }` → `200` connection, `401 { message }` invalid key.
- `DELETE /connection` → `{ "status": "missing" }`
- `POST /connection/private-access` body `{ "credential": "..." }` → connection. Optional credential used only by private actions (see README).

## Discovery

Run shape:

```json
{
  "id": "run_abc",
  "status": "running" | "succeeded" | "failed",
  "startedAt": "ISO", "finishedAt": "ISO | null",
  "steps": [
    { "key": "fetch_sources", "label": "Fetch documentation sources", "status": "pending" | "running" | "done" | "failed", "detail": "4 OpenAPI documents" }
  ],
  "summary": { "total": 47, "public": 46, "private": 1, "enabled": 40 } ,
  "error": "string | null"
}
```

- `POST /discovery/runs` → run (starts async). Requires a connection.
- `GET /discovery/runs/latest` → run or `404`.
- `GET /discovery/runs/:id` → run.

Poll every 1s while `status === "running"`.

## Catalog

`GET /catalog` → `{ "product": "brevo", "generatedAt": "ISO | null", "actions": CatalogAction[] }` (empty array before discovery).

```ts
type CatalogAction = {
  id: string;
  product: string;
  name: string;
  description: string;
  category: string;                         // e.g. "Contacts", "Lists", "Email campaigns", "Automation"
  classification: "public" | "private" | "both";
  auth: { type: "api_key" | "session" };
  input: object;                            // JSON Schema
  output: object | null;                    // JSON Schema
  transport: { method: string; baseUrl: string; path: string };
  sources: { kind: "openapi" | "docs" | "ui_capture"; ref: string }[];
  verification: { status: "documented" | "observed" | "reproduced"; evidence?: string; verifiedAt?: string; note?: string };
  enabled: boolean;
  disabledReason?: string;
};
```

`GET /catalog/export` → the same catalog as a downloadable JSON file.

## Chat

- `POST /chat/conversations` → `{ "id": "conv_abc" }`
- `GET /chat/conversations/:id` → `{ "id", "messages": Message[] }`
- `POST /chat/conversations/:id/messages` body `{ "message": "..." }` → `{ "message": Message }` (the assistant reply)

### Audit

- `GET /audit/events?conversationId=conv_abc&limit=50` → `{ "events": AuditEvent[] }`, newest first, only the signed-in user's events (limit up to 200). Payloads are redacted. See [architecture.md](architecture.md#5-observability).

```ts
type Message = {
  role: "user" | "assistant";
  content: string;                          // markdown
  toolCalls?: {
    actionId: string;
    status: "success" | "error";
    input: object;                          // sanitized arguments
    summary: string;                        // one line, e.g. "Created contact #12"
    error?: string;
  }[];
  createdAt: string;
};
```
