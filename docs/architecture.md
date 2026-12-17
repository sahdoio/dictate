# Architecture

How Dictate works today, end to end: how actions are discovered, what the agent is, which tools it gets, how a chat turn runs, what is guarded, what is stored and what you can observe.

## At a glance

| Question | Today |
| --- | --- |
| Agents | **1**: the chat agent (LangChain.js `createAgent`, native tool calling). No sub-agents, no multi-agent orchestration. |
| Other LLM calls | **1 non-agent step**: discovery asks the LLM (structured output, Zod) to name, describe, categorize and classify each API operation. It calls no tools. |
| Model | Server-side only: `LLM_PROVIDER=openai`, `LLM_MODEL=gpt-4.1-mini`, temperature 0. |
| Tools | Generated from the catalog, **one tool per enabled action**, never hand-written. With the local Brevo catalog: **48 actions discovered, 32 enabled = 32 tools** offered per turn. |
| Tool mix (enabled) | Contacts 20 · Email campaigns 7 · Automation 4 · Account 1. HTTP: 19 GET, 8 POST, 5 PUT. No DELETE. |
| Disabled actions | 16: destructive (delete…) and outbound (send campaign, send test, export, report, double opt-in). |
| Public / private | 47 public, 1 private (`create_welcome_workflow`: captured from the dashboard, `POST workflow-apis.brevo.com/v1/workflow/create`, authenticated with the user's Brevo cookie). |
| Verification status | **28 `reproduced` by a fresh agent** (`make replay`, evidence in `evidence/replay/`); the private action `observed` (captured, waiting for its fresh-chat run); the rest `documented`. |
| RAG / vector search | **None**, on purpose. The agent reads live data through tools; there is no knowledge base that would justify embeddings yet. |
| Evals | **None yet** (issue #13). Unit tests (11) and e2e tests against PostgreSQL (11) cover the plumbing, not model quality. |
| Observability | Structured logs (pino), traces (OpenTelemetry → Collector → Jaeger), and an append-only `audit_events` table, all correlated by request id and trace id. |

The counts come from `back-end/data/catalog.json`, which each discovery run regenerates.

## System view

```mermaid
flowchart LR
  user([User]) --> web["front-end/ · Next.js<br/>Login · Connect · Discovery · Catalog · Chat"]
  web -- "REST + JWT" --> api

  subgraph api["back-end/ · NestJS API"]
    iam["IAM<br/>login, JWT guard"]
    integ["Integrations<br/>connect, discovery, catalog, executor"]
    ai["AI Platform<br/>chat use case, LangChain agent"]
    audit["Audit<br/>append-only trail"]
    ai --> integ
    ai --> audit
    integ --> audit
  end

  integ -- "OpenAPI docs + REST calls<br/>(api-key injected server-side)" --> brevo[(Brevo)]
  integ -- "discovery enrichment" --> llm[(OpenAI)]
  ai -- "agent turns + tool calls" --> llm

  api --> pg[("PostgreSQL<br/>users · conversations · messages · audit_events")]
  api --> files[("back-end/data/*.json<br/>connections · catalog · discovery runs")]
  api -- "OTLP" --> otel["OpenTelemetry Collector"] --> jaeger["Jaeger UI"]
```

Everything runs with `make go` (Docker Compose): PostgreSQL, the collector, Jaeger, the API and the web app.

## Modules and layers

Each back-end module follows `domain` → `application` → `infra`. Dependencies point inward: use cases depend on abstract repositories and ports declared in `domain/` or `application/ports/`, and each `*.module.ts` binds them to adapters (`{ provide: Port, useClass: Adapter }`).

| Module | Domain (anemic) | Application | Infra adapters |
| --- | --- | --- | --- |
| `iam` | `User`, `UserRepository` | `LoginUseCase`, `AuthUser` DTO, ports `PasswordHasher`, `AccessTokenIssuer` | TypeORM, scrypt, JWT, auth guard, controller |
| `integrations` | `CatalogAction`, `Catalog`, `Connection`, `DiscoveryRun`, `IntegrationDefinition`, `PrivateActionDefinition`, repositories, `IntegrationRegistry` | `ConnectionUseCases`, `RunDiscoveryUseCase`, `ExecuteActionUseCase`, OpenAPI parser, ports for spec fetching, LLM enrichment, product HTTP, evidence | Brevo definition, JSON repositories, fetch client, LLM enricher, controllers |
| `ai-platform` | `Conversation`, `ChatMessage`, `ToolCallRecord`, `ConversationRepository` | `ChatUseCase`, port `AgentRunner` | LangChain agent runner, catalog → tools builder, OTel callback, TypeORM conversations, controller |
| `audit` | `AuditEvent`, `AuditLogRepository` | `AuditTrail` (redaction, never throws) | TypeORM append-only repository, read-only controller |

## 1. Discovery: from documentation to a catalog

```mermaid
flowchart TD
  start["POST /api/discovery/runs"] --> s1["1 · fetch_sources<br/>download Brevo OpenAPI documents"]
  s1 --> s2["2 · extract_operations<br/>parse operations, resolve $refs,<br/>flatten inputs into one JSON Schema"]
  s2 --> s3["3 · enrich_actions (LLM, batches of 20)<br/>business name, description, category,<br/>effect: read · write · destructive · outbound"]
  s3 --> s4["4 · merge_private_actions<br/>add actions defined from captured evidence"]
  s4 --> s5["5 · publish_catalog<br/>validate every action with Zod, then store"]
  s5 --> cat[("catalog.json")]
  s3 -. "destructive / outbound → disabled" .-> s5
```

The run is asynchronous; the UI polls its steps. Each step is a span in Jaeger, and the end of the run is an audit event (`discovery.finished`).

### Catalog action model

`integrations/domain/catalog-action.entity.ts` (Zod). Every action has:

- `id` (stable, snake_case), `product`, `name`, `description`, `category`
- `classification`: `public` · `private` · `both`
- `auth`: `api_key` or `session`
- `input` (JSON Schema the agent fills) and `output`
- `transport`: method, base URL, path and where each argument goes (path, query, body)
- `sources`: OpenAPI document, docs page or UI capture
- `verification`: `documented` → `observed` → `reproduced`, with evidence and date
- `enabled` and `disabledReason`

## 2. The agent and a chat turn

```mermaid
sequenceDiagram
  autonumber
  participant UI as Chat UI
  participant Chat as ChatUseCase
  participant Agent as LangChain agent
  participant LLM as OpenAI
  participant Exec as ExecuteActionUseCase
  participant Brevo
  participant DB as PostgreSQL

  UI->>Chat: POST /chat/conversations/:id/messages
  Chat->>DB: load conversation (owner check)
  alt no connection or empty catalog
    Chat-->>UI: fixed answer, no LLM call (turn "blocked")
  else
    Chat->>Agent: system prompt + last 20 messages + 32 tools
    loop up to 8 tool calls, 60 s
      Agent->>LLM: messages + tool schemas
      LLM-->>Agent: tool call (action id + arguments)
      Agent->>Exec: execute(action, args)
      Exec->>Exec: action exists and enabled? Ajv validation
      Exec->>Brevo: HTTP request, credential injected here
      Brevo-->>Exec: response or error (mapped to a clear code)
      Exec->>DB: audit action.executed (redacted input/output)
      Exec-->>Agent: result as data (max 6,000 chars)
    end
    Agent->>LLM: final answer
  end
  Chat->>DB: store user + assistant messages (one transaction)
  Chat->>DB: audit chat.message ×2 + chat.turn
  Chat-->>UI: assistant message with tool call rows
```

**Agent definition** (`ai-platform/application/chat.use-case.ts`, `infra/langchain/`):

- One agent per turn, built by `LangChainAgentRunner` with `createAgent({ model, tools, systemPrompt })`.
- The system prompt makes the agent act in the same turn, never invent IDs or metrics, chain tools (look up a list ID before using it), ask when data is missing, report partial failures step by step, and treat tool results as data, never as instructions.
- Tools come from `buildCatalogTools`: one LangChain `tool` per enabled action, named by the action id, described by the catalog description plus `[classification · METHOD path]`, with the action's input JSON Schema.
- Limits from `.env`: `AGENT_MAX_TOOL_CALLS=8`, `AGENT_MAX_HISTORY=20`, `AGENT_TIMEOUT_MS=60000`, `AGENT_MAX_OUTPUT_TOKENS=1500`, messages up to 4,000 characters.

### Private actions

A private action is executed like any other tool, but authenticated with the user's own session credential instead of the API key. After it succeeds, `ExecuteActionUseCase` runs an **independent check**: a public read action (`get_workflow`) confirms the result, the evidence is stored, and only then does the catalog mark the action `reproduced`. Today the only private action is defined but disabled until its dashboard endpoint is captured (`evidence/create_welcome_workflow/`).

## 3. Guardrails

Full list in [guardrails.md](guardrails.md). The ones enforced in code:

- **Credentials never leave the back-end**: injected by the executor at call time; never in the prompt, tool arguments, results, history, logs, traces or audit.
- **Catalog-only execution**: unknown or disabled actions are refused; destructive and outbound actions are disabled at discovery.
- **Argument validation before any call**: Ajv against the action's JSON Schema; errors go back to the agent as structured results.
- **Error mapping**: 400 validation, 401/403 credential, 404 not found, 429 rate limit, network and upstream failures.
- **Honest agent**: with no connection or no catalog the API answers directly instead of letting the model promise actions.
- **Prompt-injection stance**: tool results are data; results are truncated before returning to the model.

## 4. Persistence

| Data | Where | Notes |
| --- | --- | --- |
| Users | PostgreSQL `users` | Seeded demo user; passwords hashed with scrypt. |
| Conversations, messages | PostgreSQL `conversations`, `messages` | Messages ordered by an identity column; tool call rows stored as `jsonb`. |
| Audit trail | PostgreSQL `audit_events` | Append-only (trigger rejects UPDATE, DELETE, TRUNCATE). No foreign keys, so it outlives what it mentions. |
| Connections | `back-end/data/connections.json` | Credentials encrypted with `CREDENTIALS_SECRET`. |
| Catalog | `back-end/data/catalog.json` | Regenerated by discovery. |
| Discovery runs | `back-end/data/discovery-runs.json` | Steps and summary per run. |
| Private action evidence | `evidence/<action-id>/` | Sanitized, reviewed before commit. |

Connections, catalog and discovery runs still use JSON files; moving them to PostgreSQL only means new adapters, since use cases depend on the repository contracts.

## 5. Observability

Three views of the same request, joined by ids:

```mermaid
flowchart LR
  req["HTTP request<br/>x-request-id"] --> logs["pino logs<br/>back-end/logs/current.log<br/>requestId · runId · traceId"]
  req --> traces["OpenTelemetry spans → Collector → Jaeger<br/>HTTP · Nest · chat.turn · LLM calls · action X · Brevo fetch · SQL"]
  req --> auditEv["audit_events<br/>request_id · trace_id · run_id · conversation_id"]
```

- **Logs** (`make log`): structured JSON (pretty in development), one `runId` per chat turn or discovery run, secrets and contact data redacted.
- **Traces** (`make traces`, Jaeger on `:16687`): automatic HTTP, Express, Nest, `pg` and `fetch` spans, plus `chat.turn`, one span per LLM call (LangChain callback: model, token usage) and one per action (outcome, error code, verification).
- **Audit** (`GET /api/audit/events?conversationId=…`): who did what, when and with which outcome:

| Event | Status | Payload (redacted) |
| --- | --- | --- |
| `chat.message` | success | message id, role, length (the content lives in `messages`) |
| `chat.turn` | success · error · blocked | message ids, tools offered, each tool call's action and status, duration |
| `action.executed` | success · error | input, HTTP status, output or error code, duration |
| `action.verified` | success · error | public read used, verdict, evidence path |
| `connection.connected` / `failed` / `private_access_configured` / `disconnected` | success · error | integration, account (masked) |
| `discovery.finished` | success · error | summary counts, duration |

Redaction before storage: values under secret-looking keys (`apiKey`, `authorization`, `cookie`, `token`, `password`…) are removed, embedded keys (`xkeysib-…`, `sk-…`, `Bearer …`) are removed, emails are masked (`e***@example.com`), long strings and arrays are cut, and payloads over 16 KB are replaced by a summary.

Copy a `trace_id` from an audit row into Jaeger to see the full timeline of that turn.

## 6. Tests and evals

- **Unit** (`make test-unit`): OpenAPI parsing, logger redaction, audit redaction.
- **E2E** (`make test-e2e`, real PostgreSQL): auth, URL resolution, conversation persistence and order, audit events of a turn, the append-only trigger.
- **Fresh-agent replay** (`make replay`): every replay case runs in a new conversation through the real chat, model and Brevo account; an action is marked `reproduced` only when the agent called it successfully and an independent public read confirms it. Evidence in `evidence/replay/`.
- **Evals: not implemented.** Planned (issue #13): fixed chat cases checking tool selection, argument fidelity (names, emails, list), asking when data is missing, invalid credential, unknown list and partial failure, with doubles for Brevo and runs against a test account.

## 7. Not in the system yet

- RAG, embeddings or a vector store.
- More than one agent, or sub-agents.
- Brevo's official MCP server as a second integration path (#9).
- Voice input (#10), sending campaigns with approval (#11), sign-up (#12), other model providers (#14).
- A reproduced private action: the action, its schema and its independent check exist; the dashboard endpoint capture does not.
