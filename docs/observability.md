# Observability and telemetry

Status: **phases 0 (structured logs) and 1 (traces with OpenTelemetry and Jaeger) are implemented; phases 2 and 3 are planned** (GitHub issue #13, `priority: P2`).

Dictate runs an LLM agent that calls third-party APIs with users' credentials. When something goes wrong ("the agent said it created the list, but nothing happened"), we need to answer quickly:

- Which request, chat turn and tool calls were involved?
- What did the model decide, with which inputs, and how long did each step take?
- Did the product API fail, rate limit or reject the credential?
- How much did the turn cost in tokens?

## Principles

1. **OpenTelemetry is the standard.** Traces, metrics and logs use OpenTelemetry (OTel) and are exported over OTLP, so any backend (Grafana, Datadog, Honeycomb, New Relic...) can be plugged in without code changes.
2. **One id across signals.** Every log line carries its request id and, inside a span, its trace id. A log line leads to its trace, and a trace to its logs.
3. **No secrets or personal data in telemetry.** The rules in [guardrails.md](guardrails.md) apply to logs, span attributes, metric labels and LLM traces alike. Redaction happens before data leaves the process.
4. **Low-cardinality metrics.** Labels use action ids, status and error codes, never user ids, emails or free text.
5. **Local first.** A developer can run the whole stack with one command and see their own traces.

## Phase 0: structured logs (implemented)

- [pino](https://getpino.io) through `nestjs-pino`, one root logger for Nest, HTTP requests and domain events.
- Request id: `x-request-id`, accepted from the caller or generated. It is returned in the response and attached to every log line of the request through `AsyncLocalStorage`.
- Domain events with stable names: `auth.*`, `connection.*`, `discovery.*`, `chat.turn_started`, `chat.turn_finished`, `chat.turn_blocked`, `chat.turn_failed`, `action.executed`, `action.verified`.
- Output: colored lines in development, JSON in production (`LOG_FORMAT`). Daily rotated JSON files in `back-end/logs/` (`LOG_DIR`), 7 days kept.
- Tooling: `make log` (follow the log file) and `make logs-api-errors` (see [SETUP.md](../SETUP.md#logs)).
- Redaction: credential headers, cookies, emails, names and message contents.

## Phase 1: distributed tracing (implemented)

**Goal:** see one chat turn as a single trace, from the HTTP request to each Brevo call.

### Architecture

```
Dictate API (OTel SDK) ──OTLP/HTTP :4319──▶ OpenTelemetry Collector ──OTLP──▶ Jaeger (UI :16687)
                                                                    └──▶ (later) Langfuse, Tempo, a SaaS...
```

- The API knows only the collector (`OTEL_EXPORTER_OTLP_ENDPOINT`). Backends are configured in `docker/otel-collector/config.yaml`. Adding Langfuse or replacing Jaeger is a collector change, not a code change.
- The collector also deletes credential headers from spans, as a safety net.
- Both run in `docker-compose.yml` (`make up`, `make go`). `make traces` opens Jaeger. Jaeger stores traces in memory (local development only).

### Instrumentation

- The OTel Node SDK (`back-end/src/shared/infra/telemetry/tracing.ts`) is loaded by `main.ts` before Nest.
- Auto-instrumentation:
  - HTTP server (health checks and preflights ignored), Express and Nest.
  - `pg` (SQL statements, without parameter values).
  - `fetch`/undici: the outgoing calls to Brevo and to OpenAI.
- Manual spans (`withSpan` in `shared/infra/telemetry/spans.ts`):

```
POST /api/chat/conversations/:id/messages
└─ chat.turn                       dictate.conversation_id, dictate.run_id, dictate.tools_offered,
   │                               dictate.tool_calls, dictate.tool_calls.failed
   ├─ chat <model>                 gen_ai.system, gen_ai.request.model, gen_ai.usage.input_tokens,
   │                               gen_ai.usage.output_tokens, gen_ai.response.finish_reasons
   └─ action <action_id>           dictate.action.id, classification, verification,
      │                            dictate.action.outcome, dictate.action.error_code
      └─ POST api.brevo.com        http.response.status_code (auto)

POST /api/discovery/runs (the run continues in the background)
└─ discovery.run                   dictate.discovery.status, dictate.catalog.actions
   └─ discovery.<step>             fetch_sources, extract_operations, enrich_actions, merge_private_actions, publish_catalog
```

- **LLM spans** come from a LangChain callback (`ai-platform/infra/langchain/otel-callback-handler.ts`) and follow the OpenTelemetry **GenAI semantic conventions** (`gen_ai.*`). Prompts and completions are **not** recorded.
- **Logs:** a pino `mixin` adds `trace_id` and `span_id` to every log line written inside a span.
- **Blocked turns** (no product connected, empty catalog) add a `chat.turn_blocked` event to the request span.
- **Configuration:** the standard variables `OTEL_SDK_DISABLED`, `OTEL_SERVICE_NAME` (`dictate-api`) and `OTEL_EXPORTER_OTLP_ENDPOINT` (`http://localhost:4319`). Tracing is always off under tests. If the collector is down, the API keeps working and the spans are dropped.

### Acceptance criteria

- [x] A chat turn shows up in Jaeger as one trace: `chat.turn`, its model calls and an `action …` span per tool call, each with its Brevo HTTP span.
- [x] Log lines carry the `trace_id` of the span they were written in.
- [x] With `OTEL_SDK_DISABLED=true`, or without the collector, the API works the same.

### Next in this phase

- The front-end shows the request id in error messages, so a user report leads straight to the trace.
- Persistent trace storage when Dictate runs outside a laptop (Jaeger with a database, Grafana Tempo or a managed backend).

## Phase 2: metrics and dashboards

| Metric | Type | Labels |
| --- | --- | --- |
| `http.server.request.duration` (auto) | histogram | route, method, status |
| `dictate.chat.turns` | counter | outcome (`finished`, `blocked`, `failed`) |
| `dictate.chat.turn.duration` | histogram | outcome |
| `dictate.action.executions` | counter | action_id, outcome, error_code |
| `dictate.action.duration` | histogram | action_id |
| `gen_ai.client.token.usage` | histogram | model, token type (input/output) |
| `dictate.llm.cost_usd` | counter | model |
| `dictate.discovery.runs` | counter | integration, outcome |
| `dictate.catalog.actions` | gauge | integration, enabled, classification |
| `dictate.product.requests` | counter | integration, status class, rate_limited |

**Dashboards:**

1. **Agent health:** turns, failure rate, p95 turn latency, tool calls per turn, top failing actions.
2. **LLM cost:** tokens and cost per day and per model.
3. **Product APIs:** Brevo latency, error and 429 rates.

**Alerts (examples):**

- Chat failure rate above 5% for 10 minutes.
- Brevo 429 responses above 1% of calls.
- Daily LLM cost above budget.

## Phase 3: LLM observability and evals

- Production LLM tracing stays on OpenTelemetry (`gen_ai.*` spans in Jaeger); a Langfuse or LangSmith exporter can be added in the collector later. LangSmith is already used for the **evals** only, and the API forces LangSmith tracing off at startup.
- Each trace records the prompt version, the tools offered, the tool calls made, latency and tokens. The content of prompts and completions is redacted, or captured only when `LLM_TRACE_CONTENT=true` in local development.
- Behavioral checks (these feed the evals in issue #13):
  - **Claimed without acting:** the reply claims an action but the turn made no tool call. This is the bug that motivated this spec, now prevented in code for empty catalogs.
  - **Invented ids:** ids in the reply that came from no tool result.
  - **Blocked actions attempted:** the agent tried to send or delete.
- **Done:** agent evals (`make evals`) on the LangSmith Vitest integration: deterministic, trajectory and LLM-judge scores per run, experiments with model, prompt version and commit, and token usage in the traces. See [evals.md](evals.md). Next: run them in CI.

## Out of scope for now

- Front-end real-user monitoring (Web Vitals, session replay).
- Error tracking SaaS (Sentry). It can be added later through its OTel integration.
- Long-term log storage and retention policies beyond local rotation.
