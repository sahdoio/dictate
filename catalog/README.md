# Brevo action catalog

`brevo.catalog.json` is the catalog Dictate published for Brevo, exported from the app (Catalog → Export JSON, or `make catalog-export`). It is the format the agent uses: every action becomes one tool.

Each action has a stable `id`, a business `name` and `description`, a `category`, its `classification` (`public`, `private` or `both`), the `auth` it needs, an `input` JSON Schema (what the agent fills, validated with Ajv before any call), an `output` schema, the HTTP `transport`, its `sources`, `enabled` / `disabledReason`, and a `verification`:

| Status | Meaning |
| --- | --- |
| `documented` | Described by the official docs; not replayed yet |
| `observed` | A private action seen in the product UI, with a capture in `evidence/` |
| `reproduced` | A **fresh agent** (a new conversation in the app) ran it successfully and, for actions that change data, an independent public read confirmed it. `evidence` points to the replay report |

At the time of this export: 48 actions (47 public, 1 private), 33 enabled, **29 reproduced by a fresh agent**, and the private action `observed`. Replay evidence: [`evidence/replay/`](../evidence/replay/). The three enabled actions not reproduced need data the test account does not have (a sent A/B campaign, an existing automation workflow). Destructive and outbound actions are disabled and never replayed.

No credentials, session data or account data are stored in the catalog.
