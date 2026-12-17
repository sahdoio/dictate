# Observability and telemetry

Status: **phase 0 is implemented; phases 1 to 3 are planned** (GitHub issue #13, `priority: P2`).

Dictate runs an LLM agent that calls third-party APIs with users' credentials. When something goes wrong ("the agent said it created the list, but nothing happened"), we need to answer quickly:

- Which request, chat turn and tool calls were involved?
- What did the model decide, with which inputs, and how long did each step take?
- Did the product API fail, rate limit or reject the credential?
- How much did the turn cost in tokens?

## Principles

1. **OpenTelemetry is the standard.** Traces, metrics and logs use OpenTelemetry (OTel) and are exported over OTLP, so any backend (Grafana, Datadog, Honeycomb, New Relic...) can be plugged in without code changes.
2. **One id across signals.** Every log line of a request carries its request id now, and the trace id once tracing exists. A log line leads to its trace, and a trace to its logs.
3. **No secrets or personal data in telemetry.** The rules in [guardrails.md](guardrails.md) apply to logs, span attributes, metric labels and LLM traces alike. Redaction happens before data leaves the process.
4. **Low-cardinality metrics.** Labels use action ids, status and error codes, never user ids, emails or free text.
5. **Local first.** A developer can run the whole stack with one command and see their own traces.

## Phase 0: structured logs (implemented)

- [pino](https://getpino.io) through `nestjs-pino`, one root logger for Nest, HTTP requests and domain events.
- Request id: `x-request-id`, accepted from the caller or generated. It is returned in the response and attached to every log line of the request through `AsyncLocalStorage`.
- Domain events with stable names: `auth.*`, `connection.*`, `discovery.*`, `chat.turn_started`, `chat.turn_finished`, `chat.turn_blocked`, `chat.turn_failed`, `action.executed`, `action.verified`.
- Output: colored lines in development, JSON in production (`LOG_FORMAT`). Daily rotated JSON files in `back-end/logs/` (`LOG_DIR`), 7 days kept.
- Tooling: `make logs-api` and `make logs-api-errors` (see [SETUP.md](../SETUP.md#logs)).
- Redaction: credential headers, cookies, emails, names and message contents.

## Phase 1: distributed tracing

**Goal:** see one chat turn as a single trace, from the HTTP request to each Brevo call.

- OTel Node SDK (`@opentelemetry/sdk-node`) started before Nest. Auto-instrumentation for HTTP, Express, `pg` and `fetch` (undici).
- Manual spans:

```
POST /api/chat/conversations/:id/messages
└─ chat.turn                       dictate.conversation_id, dictate.run_id, dictate.tool_calls
   ├─ gen_ai.chat (per model call) gen_ai.system, gen_ai.request.model, gen_ai.usage.input_tokens, gen_ai.usage.output_tokens
   └─ dictate.action.execute       dictate.action.id, dictate.action.effect, dictate.action.source, outcome
      ├─ dictate.action.validate   (Ajv)
      └─ HTTP POST api.brevo.com   http.response.status_code (auto-instrumented)

POST /api/discovery/runs
└─ discovery.run                   one child span per step: fetch_sources, extract, enrich (LLM), merge_private, validate
```

- LLM spans follow the OpenTelemetry **GenAI semantic conventions** (`gen_ai.*`). Prompts and completions are **not** recorded by default.
- `@opentelemetry/instrumentation-pino` adds `trace_id` and `span_id` to every log line.
- The front-end shows the request id in error messages, so a user report leads straight to the trace.
- **Local stack:** a `docker compose` profile with `grafana/otel-lgtm` (OTel Collector, Tempo, Loki, Prometheus and Grafana in one container). It starts with `make obs-up`, and Grafana runs at `http://localhost:3002`.
- **Configuration:** standard OTel variables `OTEL_SERVICE_NAME=dictate-api`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SDK_DISABLED` (disabled by default, so `make go` keeps working without the stack).

**Acceptance criteria:**

- A chat turn that calls two actions shows up as one trace with two `dictate.action.execute` spans and their Brevo HTTP spans.
- Clicking a log line's `trace_id` in Grafana opens the trace.
- With `OTEL_SDK_DISABLED=true` there is no overhead and nothing fails.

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

- LLM tracing through LangChain callbacks with **Langfuse** (open source, self-hostable, OTel compatible). LangSmith is the managed alternative.
- Each trace records the prompt version, the tools offered, the tool calls made, latency and tokens. The content of prompts and completions is redacted, or captured only when `LLM_TRACE_CONTENT=true` in local development.
- Behavioral checks (these feed the evals in issue #13):
  - **Claimed without acting:** the reply claims an action but the turn made no tool call. This is the bug that motivated this spec, now prevented in code for empty catalogs.
  - **Invented ids:** ids in the reply that came from no tool result.
  - **Blocked actions attempted:** the agent tried to send or delete.
- A small eval dataset of chat requests with expected tool sequences runs in CI against a mocked product API.

## Out of scope for now

- Front-end real-user monitoring (Web Vitals, session replay).
- Error tracking SaaS (Sentry). It can be added later through its OTel integration.
- Long-term log storage and retention policies beyond local rotation.
