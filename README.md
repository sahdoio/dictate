# Dictate

Dictate identifies a SaaS product from its URL, connects to your account, discovers the business actions the product offers, and publishes them as a typed **action catalog** that an AI agent uses to execute actions from a chat.

[Brevo](https://www.brevo.com) is the first integration.

> Status: work in progress. Setup, demo steps, evidence and known gaps are added as features land.

## Docs

- [Architecture: agent, tools, discovery, persistence, observability](docs/architecture.md)
- [Agent architecture and communication](docs/agents.md)
- [Agent evals: cases, checks and how to run them](docs/evals.md)
- [The Brevo catalog with its replay status](catalog/README.md) and [fresh-agent replay evidence](evidence/replay/)
- [Manual test plan: what is verified and what is left, including the private action](docs/test-plan.md)
- [Product spec](docs/spec.md)
- [Guardrails](docs/guardrails.md)
- [Authentication and the default user](docs/authentication.md)
- [Connect Brevo (create the API key and connect it)](docs/connect-brevo.md)
- [Observability: logs today, telemetry plan](docs/observability.md)
- [HTTP API](docs/api.md)
- [Agent instructions](AGENTS.md)

## Stack

- `front-end/`: Next.js
- `back-end/`: NestJS, TypeORM (PostgreSQL), LangChain.js (OpenAI), Zod, Ajv
- `docker-compose.yml`: the whole local stack: PostgreSQL, OpenTelemetry Collector, Jaeger, the API and the web app

## Quick start

Requires only Docker and `make`: the API and the web app run in containers. Full guide: [SETUP.md](SETUP.md).

```bash
make go
```

That creates `.env` (with generated secrets) and starts everything in Docker: PostgreSQL, the telemetry stack, the dependency install, the migrations, the default user seed and both apps with hot reload. Then it follows their logs (Ctrl+C stops following; `make down` stops the stack):

- Web: http://localhost:3000
- API: http://localhost:4001/api/health
- Traces (Jaeger): http://localhost:16687 (`make traces`), logs: `make log`

Then:

1. Put your OpenAI key in `.env` (`OPENAI_API_KEY=sk-...`) and run `make go` again so the API container picks it up.
2. Sign in with the default local user: **`demo@dictate.dev`** / **`dictate-demo-2026`** ([docs/authentication.md](docs/authentication.md)).
3. Open **Connect**, enter `https://app.brevo.com` and paste a Brevo API key. How to create the key and which permissions it needs: [docs/connect-brevo.md](docs/connect-brevo.md).
4. Open **Discovery**, run it, then browse the **Catalog**.
5. In **Chat**, try: *"Create a contact for Eduardo (eduardo@example.com) and add him to the Newsletter list."*
6. Replay the catalog with a fresh agent: `make replay`. Each action runs in a new conversation, is checked through Brevo's public API, and is marked **reproduced** in the catalog with its evidence in `evidence/replay/` (see [Fresh-agent replay](#fresh-agent-replay)).

Run `make` to list every command (database, tests, lint, reset).

## Fresh-agent replay

`make replay` proves the catalog works end to end, action by action:

- Each replay case opens a **new conversation** (a fresh agent with no history) and asks for one action in plain language, through the same chat a user goes through.
- The action counts as **reproduced** only when the agent called it successfully and, for actions that change data, an independent read through Brevo's public API confirms the result (run by code, not by the model).
- Reproduced actions are marked in the catalog (Catalog → *Reproduced by a fresh agent*), and the run writes `evidence/replay/<run>/summary.md` and `report.json`. Prompts are redacted and the agent's answers are not stored.
- Objects it creates are named `dictate-replay-…`. Nothing is sent: campaigns stay drafts. Destructive and outbound actions are disabled in the catalog and never replayed.
- `make catalog-export` copies the catalog, with its replay status, into [`catalog/brevo.catalog.json`](catalog/brevo.catalog.json).
- `make replay ONLY=get_lists,create_list` replays some actions only. The cases live in `back-end/src/modules/integrations/infra/brevo/brevo.replay-cases.ts`.
