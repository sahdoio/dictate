# Dictate

Dictate identifies a SaaS product from its URL, connects to your account, discovers the business actions the product offers, and publishes them as a typed **action catalog** that an AI agent uses to execute actions from a chat.

[Brevo](https://www.brevo.com) is the first integration.

> Status: work in progress. Setup, demo steps, evidence and known gaps are added as features land.

## Docs

- [Product spec](docs/spec.md)
- [Guardrails](docs/guardrails.md)
- [Authentication and the default user](docs/authentication.md)
- [HTTP API](docs/api.md)
- [Agent instructions](AGENTS.md)

## Stack

- `front-end/`: Next.js
- `back-end/`: NestJS, TypeORM (SQLite), LangChain.js, Zod

## Quick start

Requires Node.js 22.22+ (or 24.15+) and pnpm.

```bash
pnpm install
cp .env.example back-end/.env   # then fill in OPENAI_API_KEY, CREDENTIALS_SECRET and JWT_SECRET
pnpm db:setup                   # migrations + default user
pnpm dev                        # front-end on :3000, back-end on :4001
```

Sign in at http://localhost:3000 with the default local user:

- Email: `demo@dictate.dev`
- Password: `dictate-demo-2026`

Details and how to change them: [docs/authentication.md](docs/authentication.md).
