# Dictate

Dictate identifies a SaaS product from its URL, connects to your account, discovers the business actions the product offers, and publishes them as a typed **action catalog** that an AI agent uses to execute actions from a chat.

[Brevo](https://www.brevo.com) is the first integration.

> Status: work in progress. Setup, demo steps, evidence and known gaps are added as features land.

## Docs

- [Product spec](docs/spec.md)
- [Guardrails](docs/guardrails.md)
- [Agent instructions](AGENTS.md)

## Stack

- `front-end/`: Next.js
- `back-end/`: NestJS, LangChain.js, Zod

## Quick start

Requires Node.js 22.22+ (or 24.15+) and pnpm.

```bash
pnpm install
cp .env.example back-end/.env   # then fill in OPENAI_API_KEY and CREDENTIALS_SECRET
pnpm dev                        # front-end on :3000, back-end on :4001
```
