# Dictate — Product Spec (MVP)

## Goal

Build a web app that identifies a SaaS product from its URL, guides the user to connect an account, discovers the product's business actions, and publishes them as a typed catalog that an AI agent uses to execute actions from a chat. Brevo is the first integration. Discovery and the catalog are designed to work with products the app has not seen before.

The MVP is also the foundation of **Dictate**, a product where a merchant describes a promotion in plain language and the agent prepares the email campaign. In this MVP that shows up as a demo scenario only (campaign draft from chat); voice input is future work.

## Scope

### In scope (P0, today)

1. Connect Brevo with an API key.
2. Run discovery and watch its progress.
3. Browse the action catalog.
4. Execute public actions from the chat.
5. Execute at least one private action from a fresh chat and verify it independently.
6. README with setup, demo steps, evidence and known gaps.

### Out of scope (P2, documented future work)

- Execution through Brevo's official MCP server.
- Voice input and transcription.
- Sending campaigns (with explicit approval).
- Sign-up and password reset (login exists; a seeder creates the default user).
- Eval suite and external tracing.
- Local / alternative models (Ollama, OpenRouter).

## User flows

### 1. Connect a product

1. The user lands in the chat. With no connection, the chat points to the setup screen (also reachable from Settings).
2. The user enters the product URL (e.g. `https://app.brevo.com`). The backend matches the domain to an integration.
3. The setup screen lists the authentication methods. API key is implemented; OAuth and MCP are described as future options.
4. The screen explains where to create the API key and provides a dedicated input.
5. The backend validates the key with `GET https://api.brevo.com/v3/account` and returns the result. The key never goes back to the frontend.
6. After a successful connection, the chat shows suggestions such as "Create a contact", "Create a draft campaign" and "List my campaigns".

### 2. Discover and browse the catalog

1. The user starts discovery. The UI shows progress steps (fetch sources → extract operations → group into business actions → merge private actions → validate catalog).
2. Sources for Brevo:
   - Public: the official OpenAPI document, filtered to Contacts, Lists, Email Campaigns and Automation/Workflows.
   - Private: evidence captured from the authenticated UI (see flow 4).
3. An LLM step groups documented operations into business actions with stable IDs and business descriptions. Output is validated with Zod.
4. The catalog screen lists every action with its classification (`public`, `private`, `both`) and verification status, and shows details on click.

### 3. Execute a request in the chat

Demo request: *"Create a contact for Eduardo (eduardo@example.com) and add him to the Newsletter list."*

1. The agent selects catalog tools, creates the contact, then adds it to the list (looking up the list ID first).
2. The chat reports each step. If the contact is created and the list step fails, the user sees which steps completed.
3. Error cases shown clearly: invalid credential, unknown list, upstream failure.

Dictate demo request: *"I have 40 pairs of sneakers sitting in stock. I want to offer 20% off until Sunday."*

1. The agent summarizes the offer, computes the end date and price, asks for missing facts (product link, target list), takes the sender from the account, and shows the draft (subject, preview text, body, call to action) as an email preview card.
2. The user asks for changes or approves the card, and the agent saves the campaign as a **draft**. Nothing is sent.

### 4. Private action from a fresh chat

Chosen action: **create an inactive workflow from the "Welcome message" template**. The UI offers it; the public API reference only documents reading workflows.

Acceptance (all three in the same run):

- **A. Discovery and catalog.** After discovery, the catalog shows `create_welcome_workflow` as `private`, with the evidence captured from the dashboard.
- **B. Agent execution.** In a new chat: *"Create a welcome workflow and leave it inactive."* The agent uses the catalog action; the backend calls Brevo's own endpoint with the connected user's authorization. No clicks, no UI automation.
- **C. Independent verification.** The backend reads `GET /v3/automation/workflows` (public API) and confirms the new workflow ID exists in the connected account and is inactive. The ID and status are stored as evidence and the action is marked `reproduced`.

Fallback: if the programmatic path cannot be reproduced, the action stays in the catalog as `observed` with its evidence, and the gap is documented in the README.

**Outcome (fallback applied).** A is met: the endpoint was captured (`evidence/create_welcome_workflow/capture.md`). For B, a fresh chat calls the action through the back-end, but Brevo answers HTTP 403 to the dashboard login used outside the browser it came from, so C is not reached. Dictate does not try to get around this protection. The agent explains the refusal and does not retry, and the action stays `observed`. The next step is to run private actions inside the user's own browser session (see the README, Private action).

## Catalog model

```ts
type CatalogAction = {
  id: string;                       // stable, snake_case, e.g. "add_contact_to_list"
  product: "brevo";
  name: string;                     // human label
  description: string;              // business description used by the agent
  classification: "public" | "private" | "both";
  auth: { type: "api_key" | "session"; header?: string };
  input: JSONSchema;                // derived from the Zod schema
  output: JSONSchema;
  transport: {
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    path: string;                   // e.g. "/v3/contacts/lists/{listId}/contacts/add"
    baseUrl: string;
  };
  sources: { kind: "openapi" | "docs" | "ui_capture"; ref: string }[];
  verification: {
    status: "documented" | "observed" | "reproduced";
    evidence?: string;              // path under evidence/
    verifiedAt?: string;
  };
  enabled: boolean;                 // false for destructive/outbound actions in the MVP
};
```

Action IDs are derived deterministically from the OpenAPI `operationId` (e.g. `contacts_addContactToList` → `add_contact_to_list`), so they are stable across discovery runs. The LLM adds the business name, description, category and effect.

Initial scope (Brevo): every operation tagged Contacts, Email Campaigns and Automation, plus `get_account` and `get_senders` (47 operations). Key actions for the demos:

| ID | Classification | Enabled |
| --- | --- | --- |
| `get_account`, `get_senders` | public | yes |
| `get_contact_info`, `create_contact`, `update_contact` | public | yes |
| `get_lists`, `create_list`, `add_contact_to_list`, `get_contacts_from_list` | public | yes |
| `get_email_campaigns`, `create_email_campaign` (draft), `update_email_campaign` | public | yes |
| `list_workflows`, `get_workflow` | public | yes |
| `create_welcome_workflow` | private | after capture |
| Deletes, sends, exports, status changes, imports | public | no (MVP guardrail) |

## Architecture

- `front-end/`: Next.js (App Router). Screens: Chat, Connect, Discovery, Catalog.
- `back-end/`: NestJS, layered per module.
  - `iam`: users stored with TypeORM, login with JWT, global auth guard. A seeder creates the default user.
  - `integrations`: product detection by domain, connection validation, discovery runs, catalog store, executor.
  - `ai-platform`: chat endpoints (streamed) and two LangChain.js agents declared as data. The campaign strategist talks to the user and delegates product actions to the product operator, whose tools are built from the enabled catalog actions. See `docs/agents.md`.
- Persistence: TypeORM + PostgreSQL (Docker) for users, conversations, messages and an append-only audit trail (migrations + seeders). Connections, discovery runs and the catalog use JSON files in `back-end/data/`. Credentials are encrypted at rest.
- LLM: configurable via env (`LLM_PROVIDER`, `LLM_MODEL`), OpenAI by default, native tool calling.

## Adding another product

1. Add a domain matcher and an auth descriptor.
2. Point discovery at the product's OpenAPI document (or docs index) and choose the tags to include.
3. Add private actions with captured evidence, if any.
4. Run discovery; the agent picks up the new tools automatically.

## Acceptance criteria (delivery)

- An evaluator connects their own Brevo account, follows discovery, browses the catalog and runs actions from the chat.
- A fresh chat executes at least one private action and the evidence shows the verified result.
- No secrets in the repo, catalog or examples.
- README in English: setup, model configuration, demo steps, catalog, reproducible evidence, known gaps, next steps.
