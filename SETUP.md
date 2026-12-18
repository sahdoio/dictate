# Local setup

**Everything runs in Docker** (`docker-compose.yml`): PostgreSQL, the telemetry stack, the **API
(NestJS, `back-end/`)** and the **web app (Next.js, `front-end/`)**, with hot reload (the repository is
bind-mounted into the app containers). Every `Makefile` target loads the root `.env`, which the API,
the database scripts, the tests and docker compose also read.

`make go-local` keeps the previous hybrid setup (infrastructure in Docker, both apps on the host);
it needs Node.js and pnpm.

## Requirements

- Docker (Docker Desktop or OrbStack)
- Only for `make go-local`, tests and lint on the host: Node.js 22.22+ or 24.15+ and pnpm (`corepack enable`)
- `make` and `openssl` (preinstalled on macOS and most Linux distributions)
- An OpenAI API key with credits, for the chat and the LLM step of discovery
- A Brevo account (the free plan works) and an API key from it, to connect in the app

## First run (and every day)

```bash
make go
```

It:

1. creates `.env` from `.env.example` and generates `CREDENTIALS_SECRET` and `JWT_SECRET`;
2. starts PostgreSQL on `:5442` (databases `dictate` and `dictate_test`), the OpenTelemetry Collector (`:4319`) and Jaeger (`:16687`), and waits until they are healthy;
3. installs dependencies in a one-shot `deps` container (`pnpm install`, into Docker volumes);
4. applies the migrations and seeds the default user (in the `api` container, before it starts);
5. starts both apps in containers and follows their logs (Ctrl+C stops following, `make down` stops the stack):
   - Web: http://localhost:3000
   - API: http://localhost:4001/api/health
   - Traces (Jaeger): http://localhost:16687

**Before the first chat**, set your OpenAI key in `.env`, then run `make go` again so the API container is recreated with it:

```bash
OPENAI_API_KEY=sk-...
```

Then sign in with the default local user (see [docs/authentication.md](docs/authentication.md)):

| Email | Password |
| --- | --- |
| `demo@dictate.dev` | `dictate-demo-2026` |

## Commands

| Command | What it does |
| --- | --- |
| `make` | List every target |
| `make go` | Infra up, dependencies, migrations, seed, then API + web |
| `make go-hard` | Wipe the database volume and local data, then `make go` |
| `make up` / `make down` | Start / stop PostgreSQL, the OpenTelemetry Collector and Jaeger (data is kept) |
| `make traces` | Open Jaeger, the trace UI (see [Traces](#traces)) |
| `make dev` | Pending migrations + API and web together |
| `make api` / `make web` | Only one of the apps |
| `make db-migrate` / `make db-revert` | Apply pending migrations / revert the last one |
| `make db-status` | List migrations and whether they ran |
| `make db-seed` | Create the default user when missing (idempotent) |
| `make db-reset` | Drop every table, migrate and seed again |
| `make db-migration create_campaigns` | Create an empty migration file (register it in `back-end/src/shared/infra/database/data-source.ts`) |
| `make db-shell` | Open `psql` on the development database |
| `make catalog-export` | Copy the published catalog into `catalog/brevo.catalog.json` |
| `make replay` | Replay the catalog with a fresh agent per action and mark what it reproduced (`ONLY=get_lists,create_list` for some actions); evidence in `evidence/replay/` |
| `make evals` | Run the agent evals: real model, Brevo double, 3 runs per case (`ONLY=offer_to_draft REPEAT=5 JUDGES=false`); `LANGSMITH=1` uploads the experiment to LangSmith. See [docs/evals.md](docs/evals.md) |
| `make test` | Unit tests + e2e tests (the e2e suite uses the real PostgreSQL, database `dictate_test`). Like `make evals`, `make lint` and `make typecheck`, it runs inside the API container while the stack is up (`make go`), so the host needs no Node.js; without the container it uses the host's pnpm |
| `make log` | Follow the API log file live, pretty printed (see [Logs](#logs)); `make logs-api` is the same |
| `make logs-api-errors` | Last warnings and errors from the API log |
| `make lint` / `make typecheck` / `make build` | Quality checks and production builds |

Equivalents with pnpm: `pnpm dev`, `pnpm --filter back-end <script>`, `pnpm --filter front-end <script>`.
The back-end loads the root `.env` on its own, so these work without `make` too.

## Environment variables

All of them live in the root `.env` ([`.env.example`](.env.example) documents each one). The ones you may need to touch:

**Ports.** Every host port is a variable with a default. The URLs that depend on them (`FRONTEND_ORIGIN`, `NEXT_PUBLIC_API_URL`, `DATABASE_URL`, `TEST_DATABASE_URL`, `OTEL_EXPORTER_OTLP_ENDPOINT`) are derived, so changing a port in `.env` is enough. Set one of those URLs only to point somewhere else. To try other ports once, without editing `.env`: `make go WEB_PORT=3100 PORT=4101`.

| Variable | Default | Notes |
| --- | --- | --- |
| `OPENAI_API_KEY` | empty | Required for the chat and LLM descriptions during discovery |
| `LLM_MODEL` | `gpt-4.1-mini` | Any OpenAI chat model with tool calling |
| `WEB_PORT` | `3000` | Host port of the web app |
| `PORT` | `4001` | Host port of the API |
| `POSTGRES_PORT` | `5442` | Host port of PostgreSQL |
| `OTEL_COLLECTOR_PORT` | `4319` | Host port of the OpenTelemetry Collector |
| `JAEGER_UI_PORT` | `16687` | Host port of the Jaeger UI |
| `SEED_USER_*` | demo user | Default user created by `make db-seed` |
| `CREDENTIALS_SECRET`, `JWT_SECRET` | generated | Created by `make env`. Changing `CREDENTIALS_SECRET` invalidates saved product connections |

## Logs

The API logs with [pino](https://getpino.io) through `nestjs-pino`:

- **Terminal** (`make go`, `make dev`, `make api`): colored, human-readable lines.
- **Files**: one JSON object per line in `back-end/logs/` (git-ignored), rotated daily, 7 days kept. `back-end/logs/current.log` always points at today's file.
- **Follow them** from another terminal with `make log`, or list recent problems with `make logs-api-errors`.

Every HTTP request gets a request id (`x-request-id`, accepted from the caller or generated). It is returned in the response header and attached to the request's log line and to every domain event logged while handling it (`chat.turn_started`, `action.executed`, ...). To trace one chat turn:

```bash
grep '<request-id>' back-end/logs/current.log | pnpm --filter back-end exec pino-pretty
```

Credentials, cookies, emails and message contents are redacted before they are written. Settings (`.env`): `LOG_LEVEL`, `LOG_FORMAT` (`pretty` or `json`), `LOG_DIR`. Telemetry plans (traces, metrics, LLM tracing): [docs/observability.md](docs/observability.md).

## Traces

The API is instrumented with **OpenTelemetry**. It sends traces to the **OpenTelemetry Collector** (`:4319`), which forwards them to **Jaeger**, the trace UI. Both run in Docker with `make up` / `make go`.

```
Dictate API ──OTLP──▶ OpenTelemetry Collector ──▶ Jaeger (http://localhost:16687)
```

Open Jaeger with `make traces`, pick the service **dictate-api**, click **Find Traces** and open a request. A chat turn shows up as one timeline:

```
POST /api/chat/conversations/:id/messages
└─ chat.turn                      tools offered, tool calls, failures
   ├─ chat gpt-4.1-mini           model, input and output tokens
   ├─ action contacts_create_list outcome, error code
   │  └─ POST api.brevo.com       status code
   └─ chat gpt-4.1-mini
```

Discovery runs show one span per step (`discovery.fetch_sources`, `discovery.enrich_actions`, ...), and SQL queries appear under the requests that ran them. Every log line written inside a span carries its `trace_id`, so you can go from a log line to its trace by searching the id in Jaeger.

Prompts, completions, credentials and personal data are not recorded. Jaeger keeps traces in memory, so they reset when its container restarts. Set `OTEL_SDK_DISABLED=true` in `.env` to turn tracing off. Plans for metrics and LLM tracing: [docs/observability.md](docs/observability.md).

## Where data lives

- PostgreSQL (Docker volume `dictate-postgres-data`): users.
- `back-end/data/` (git-ignored JSON files): product connections (credentials encrypted), discovery runs, the published catalog and conversations.
- `evidence/`: verification evidence for private actions, meant to be committed after review.

## Troubleshooting

- **Port already in use:** another project holds one of `:3000`, `:4001`, `:5442`, `:4319` or `:16687`. Set the matching variable in `.env` (`WEB_PORT`, `PORT`, `POSTGRES_PORT`, `OTEL_COLLECTOR_PORT`, `JAEGER_UI_PORT`) and run `make go` again; the URLs follow. If your `.env` was created before ports were derived, it may still set those URLs with the old ports. `make go` warns about each one (for example *.env sets FRONTEND_ORIGIN to another localhost port than WEB_PORT=3030*). Comment that line out.
- **`429 You have no credits remaining` in the chat:** the OpenAI account needs credits (Settings → Billing).
- **`Your session expired`:** sign in again; tokens last 12 hours (`JWT_EXPIRES_IN_SECONDS`).
- **Start over:** `make go-hard`.
