# AGENTS.md

Instructions for any coding agent (Claude Code, Codex, Cursor, etc.) working in this repository.

## What this project is

Dictate discovers the business actions a SaaS product offers, organizes them into a typed **action catalog**, and lets an AI agent execute those actions from a chat. Brevo is the first integration. The full spec lives in [`docs/spec.md`](docs/spec.md).

## Non-negotiable rules

1. **English only.** Code, identifiers, comments, commit messages, docs, specs, issues and UI copy are written in English.
2. **Authorship.** Commits are authored by the repository owner only. Never add `Co-Authored-By` trailers, "Generated with" footers or any AI attribution to commits, PRs or files.
3. **Two separate apps.** `front-end/` is Next.js. `back-end/` is NestJS. Do not merge them, do not move backend logic into Next.js route handlers.
4. **Secrets never leave the backend.** API keys, session tokens and cookies are never sent to the LLM, never logged, never returned to the frontend, never committed. See [`docs/guardrails.md`](docs/guardrails.md).
5. **Scope discipline.** Only work on issues labeled `priority: P0` unless told otherwise. `priority: P2` items are documented future work.

## Repository layout

```
front-end/            Next.js app (connect, discovery, catalog, chat screens)
back-end/             NestJS API
  src/modules/
    iam/              Users (TypeORM), login with JWT, global auth guard
  src/database/       TypeORM data source, migrations, seeders
    integrations/     Product detection, connection, discovery, catalog, executor
      brevo/          Brevo-specific client, OpenAPI source, private actions
    ai-platform/      Chat endpoint and LangChain.js agent
docs/                 Spec, guardrails, decisions
evidence/             Sanitized evidence for private actions (no secrets)
.claude/skills/       Task playbooks for agents
```

## Backend architecture

- Layered per module: `controllers` → `use-cases` → `services` / `repositories`. Use cases orchestrate a flow; services wrap external systems.
- The catalog model is a Zod schema (`catalog.schema.ts`); every published catalog is validated against it.
- Each action carries a JSON Schema for its input, derived from the product's OpenAPI document (or written by hand for private actions). The executor validates arguments against it with Ajv **before** calling the product API.
- Agent tools are generated from the catalog, never hand-written per action.
- The LLM provider and model are configured server-side via env vars (`LLM_PROVIDER`, `LLM_MODEL`).

## Commands

```bash
make go               # .env, PostgreSQL (Docker), deps, migrations, seed, API + web
make test             # unit + e2e (e2e uses the real PostgreSQL)
make lint
make db-migration create_x   # then register the class in back-end/src/database/data-source.ts
```

See SETUP.md for every target. Configuration lives in the root `.env` only.

## Definition of done for any change

- Type-checks and lints pass.
- No secrets in diffs (`git diff | grep -iE "xkeysib|api[_-]?key|cookie"` returns nothing sensitive).
- If you added or changed a catalog action, its `verification` status and `source` are accurate.
- User-visible behavior is described in the PR body in English.

## Skills

- [`.claude/skills/add-catalog-action/SKILL.md`](.claude/skills/add-catalog-action/SKILL.md): add or verify an action in the catalog.
- [`.claude/skills/add-integration/SKILL.md`](.claude/skills/add-integration/SKILL.md): onboard a new product.
- [`.claude/skills/record-private-action-evidence/SKILL.md`](.claude/skills/record-private-action-evidence/SKILL.md): capture and sanitize evidence for a private action.
