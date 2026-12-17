# Dictate

Dictate identifies a SaaS product from its URL, connects to your account, discovers the business actions the product offers, and publishes them as a typed **action catalog** that an AI agent uses to execute actions from a chat.

[Brevo](https://www.brevo.com) is the first integration.

> Status: work in progress. Setup, demo steps, evidence and known gaps are added as features land.

## Docs

- [Architecture: agent, tools, discovery, persistence, observability](docs/architecture.md)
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

Run `make` to list every command (database, tests, lint, reset).
