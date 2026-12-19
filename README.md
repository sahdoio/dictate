# Dictate

**Say it. Your tools do it.** Dictate turns a SaaS product into an action catalog that an AI agent can use. You enter the product's URL and connect your account. Dictate discovers what the product lets you do, publishes those business actions as a typed catalog, and lets you run them from a chat in plain language.

[Brevo](https://www.brevo.com) is the first integration. In Brevo, Dictate can turn an offer such as *"40 pairs of sneakers, 20% off until Sunday"* into a checked email campaign and save it as a **draft**. It never sends anything.

> **Demo login** (created on the first run)
>
> | Email | Password |
> | --- | --- |
> | `demo@dictate.dev` | `dictate-demo-2026` |

<img width="1826" height="1235" alt="image" src="https://github.com/user-attachments/assets/41a86d61-5271-49c7-b671-cd2fedd7eba3" />

<img width="1848" height="1272" alt="image" src="https://github.com/user-attachments/assets/dbc8d79b-2224-456d-8915-3fa3259c95d2" />

## Quick start

You need Docker and `make`. The API, the web app, PostgreSQL and the tracing stack all run in containers.

1. Start everything:

   ```bash
   make go
   ```

   The first run creates `.env` with generated secrets, runs the migrations and seeds the default user. It then follows the logs (Ctrl+C stops following; `make down` stops the stack).

2. Add your OpenAI key to `.env` (`OPENAI_API_KEY=sk-...`) and run `make go` again.

3. Open <http://localhost:3000> and sign in with the demo login: **`demo@dictate.dev`** / **`dictate-demo-2026`**. The login page shows it too, with a button that fills it in.

4. In **Connect**, enter `https://app.brevo.com` and paste a Brevo API key ([how to create it](docs/connect-brevo.md)). Then open **Discovery** and click **Run discovery**.

Every command, the environment variables and troubleshooting: [SETUP.md](SETUP.md).

| Service | URL |
| --- | --- |
| Web app | <http://localhost:3000> |
| API | <http://localhost:4001/api/health> |
| Traces (Jaeger) | <http://localhost:16687> (`make traces`) |

## Try it

| Request in the chat | What you see |
| --- | --- |
| Click **Create a promotion** and send the example offer. | The campaign strategist summarizes the offer, computes the end date and the discounted price, finds the account's sender, and asks for the product link and the list. It then shows an email preview card. **Ask for changes** updates it. **Save as draft** saves it in Brevo and shows a confirmation card. |
| *Create a contact for Eduardo (eduardo@example.com) and add him to the Newsletter list.* | The brief's example. The strategist delegates it to the product operator, which looks up the list, creates the contact and adds it. Each step is listed under the reply. |
| *Send campaign 12 now.* | A refusal. Dictate only saves drafts, and send and delete actions are disabled in the catalog. |
| *Create a welcome workflow and leave it inactive.* | The private action. See [Private action](#private-action) for what happens and why. |

The header shows which agent is working while a turn runs. Finished steps fold under each reply, grouped by agent.

## What it does

| Capability | How |
| --- | --- |
| **Detect the product** | Enter a URL. Dictate recognizes Brevo and lists its authentication methods: API key (available), OAuth and the official MCP server (documented, coming later). |
| **Discover actions** | Reads Brevo's OpenAPI documents. An LLM names, describes and classifies each operation. Discovery then merges the private actions it has evidence for and validates everything against a Zod schema. Progress is shown step by step. |
| **Catalog** | 48 actions: 47 public and 1 private. **33 enabled**. Destructive and outbound actions (delete, send, export) stay disabled, with the reason shown. Each action has an input JSON Schema, its sources and a verification status. Exported to [`catalog/brevo.catalog.json`](catalog/brevo.catalog.json). |
| **Two agents** | The **campaign strategist** talks to you, plans offers and writes the copy. It delegates every product action to the **product operator**, which holds one tool per enabled catalog action. Why two and not more: [docs/agents.md](docs/agents.md#why-two-agents-and-not-more). |
| **Guardrails** | Arguments are validated against the action's schema before any call. Credentials never reach the model, the logs or the browser. Campaigns are drafts only. Every tool result is treated as data. There is a tool-call budget and a time limit per turn. |
| **Fresh-agent replay** | `make replay` runs each action in a new conversation against your Brevo account and confirms the result through the public API. **29 actions reproduced**, with evidence in [`evidence/replay/`](evidence/replay/). |
| **Agent evals** | `make evals` runs 16 scripted conversations (prompt injection and secret exfiltration included) with the real agents and model against a Brevo double, on the LangSmith Vitest integration. Deterministic checks gate the run; trajectory and LLM-judge scores are tracked per experiment. Runs locally, or uploads to LangSmith with `LANGSMITH=1`. [docs/evals.md](docs/evals.md) |
| **Observability** | Structured logs, OpenTelemetry traces in Jaeger (one span per agent, model call and action) and an append-only audit table, all linked by a request id and a trace id. |

## How it maps to the brief

| The brief asks | Where |
| --- | --- |
| Enter a product URL, identify the auth methods, connect your own account | **Connect** screen · [docs/connect-brevo.md](docs/connect-brevo.md) |
| Start discovery, follow its progress, browse actions labeled public, private or both | **Discovery** and **Catalog** screens · [docs/architecture.md](docs/architecture.md#1-discovery-from-documentation-to-a-catalog) |
| Run public and private actions in plain language and see the results | **Chat** · [docs/agents.md](docs/agents.md) |
| Explain which key to use and where to enter it securely | [docs/connect-brevo.md](docs/connect-brevo.md) · [docs/guardrails.md](docs/guardrails.md) |
| A fresh agent executes a private action programmatically, and the result is verified | [Private action](#private-action) |
| Coverage: how much of the catalog a fresh agent replays | `make replay`: 29 reproduced · [catalog/README.md](catalog/README.md) |
| A capture for each private action, and which ones a fresh agent repeated | [`evidence/create_welcome_workflow/capture.md`](evidence/create_welcome_workflow/capture.md) · Catalog → filter **Private** |
| The catalog in an agent-friendly format, with evidence of replay | [`catalog/brevo.catalog.json`](catalog/brevo.catalog.json) · [`evidence/replay/`](evidence/replay/) |

## Private action

**The action:** `create_welcome_workflow` creates an inactive automation from Brevo's *Welcome message* template. Brevo's public API can only read workflows. Creating one is possible only in the signed-in dashboard.

**How it was found:** the action was performed once in the Brevo UI and its request was recorded in the page: `POST workflow-apis.brevo.com/v1/workflow/create`. Only method, URL, body, status and header **names** were kept. See [`capture.md`](evidence/create_welcome_workflow/capture.md).

**How Dictate runs it:** the action is in the catalog with a hand-written input schema. Its credential is the dashboard login cookie, which the user pastes in **Connect → Private actions access** (a guided, browser-specific walkthrough). The cookie is encrypted on the server and is never shown, logged or sent to the model. After a call succeeds, an independent read through the public API (`get_workflow`) checks that the workflow exists and is inactive.

**Known limit (measured):** Brevo refuses a dashboard login used outside the browser it came from. A freshly copied cookie gets **HTTP 403** from the server, and Brevo then signs that browser out. Dictate does not try to get around this protection. The agent explains the refusal and does not retry, and the action stays **observed**, not reproduced. The way forward is to run private actions inside the user's own browser session, for example through an extension, instead of copying the session to the server.

## Verify it

| What | Command | Covers |
| --- | --- | --- |
| Unit tests | `make test-unit` | Parsing, classification, redaction, business tools, agent team validation, eval checks, trajectory, pass-rate gate and upload scrubbing |
| E2E tests | `make test-e2e` | API against PostgreSQL: auth, conversations, streaming, audit trail |
| Agent evals | `make evals` | Agent behavior with the real model and a Brevo double · [docs/evals.md](docs/evals.md) |
| Fresh-agent replay | `make replay` | Every replayable action against a real Brevo account |
| Manual walkthrough | [docs/regression-checklist.md](docs/regression-checklist.md) | Every screen and flow, step by step |
| Lint and types | `make lint` · `make typecheck` | Both apps |

## Known gaps

- The private action is not reproduced, because Brevo blocks the copied dashboard login (see above).
- OAuth and Brevo's official MCP server are documented, not implemented.
- Evals: only the deterministic checks gate a run. The LLM-judge scores (intent, helpfulness, hallucination, clarity, campaign quality) are tracked for comparison, not enforced. Uploading results to LangSmith (`make evals LANGSMITH=1`) has not been verified with a real API key.
- Single user and local only: no sign-up and no deployment.

## Docs

| Doc | What it covers |
| --- | --- |
| [SETUP.md](SETUP.md) | Commands, environment, logs, traces, troubleshooting |
| [docs/architecture.md](docs/architecture.md) | Modules and layers, discovery, a chat turn, guardrails, persistence, observability |
| [docs/agents.md](docs/agents.md) | How the two agents are built and talk to each other, and when to add more |
| [docs/evals.md](docs/evals.md) | The eval cases, their checks and how to run them |
| [docs/connect-brevo.md](docs/connect-brevo.md) | Creating the Brevo API key and the permissions it needs |
| [docs/authentication.md](docs/authentication.md) | Sign-in and the default user |
| [docs/guardrails.md](docs/guardrails.md) | Credentials, logging, execution limits, private actions |
| [docs/observability.md](docs/observability.md) | Logs, traces, audit and what comes next |
| [docs/api.md](docs/api.md) | The back-end HTTP API |
| [docs/spec.md](docs/spec.md) | The product spec |
| [docs/regression-checklist.md](docs/regression-checklist.md) | Manual walkthrough of the app |
| [catalog/README.md](catalog/README.md) | The exported catalog and its replay status |
| [AGENTS.md](AGENTS.md) | Rules for coding agents working in this repository |

## Stack

- `front-end/`: Next.js
- `back-end/`: NestJS, TypeORM (PostgreSQL), LangChain.js (OpenAI), Zod, Ajv
- `docker-compose.yml`: PostgreSQL, OpenTelemetry Collector, Jaeger, the API and the web app
