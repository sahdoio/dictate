# Manual test plan

What an evaluator will try, what has already been proven, and what is still missing. The most important open item is [section 3](#3-the-critical-test-a-private-action-from-a-fresh-chat): the brief requires it, and it does not pass yet.

Status legend: ✅ verified · ⬜ to test · ❌ fails today (known gap)

Last updated: 2026-12-17.

## 1. Already verified

| Area | What was proven | How |
| --- | --- | --- |
| Connect | Brevo connected with an API key; the account email shows in the sidebar | Connect screen |
| Chat → public action | Contact created from the chat | Chat, confirmed in Brevo |
| Chat → public action | Contacts listed from the chat | Chat |
| Chat → public action | Email campaigns listed (`get_email_campaigns`) and contact lists listed (`get_lists`) | Chat, 2026-12-17 |
| Persistence | Conversation stored in PostgreSQL; `action.executed`, `chat.message` and `chat.turn` audit events with request id and trace id; account email masked in the audit payload | `messages` and `audit_events` tables |
| Run | `make go` starts the whole stack in Docker; API and web return 200 | Local run |
| **Fresh-agent replay** | **29 of the 32 enabled public actions reproduced**, each in a new conversation, writes confirmed through the public API (folders, lists, attributes, contacts, add contact to list, draft campaigns, image upload, account, senders, segments, workflows list) | `make replay`, [evidence/replay/](../evidence/replay/), [catalog/](../catalog/) |

## 2. Remaining tests on the public flow

Run them with the stack up (`make go`), signed in as `demo@dictate.dev`.

### 2.1 Fresh start (first impression)

| # | Test | Expected | Status |
| --- | --- | --- | --- |
| 2.1.1 | Clone the repository into a new folder and follow only the README (`make go`) | `.env` is created with generated secrets, a warning says `OPENAI_API_KEY` is empty, every container starts | ⬜ |
| 2.1.2 | Set `OPENAI_API_KEY` in `.env` and run `make go` again | The API container is recreated and the chat answers | ⬜ |
| 2.1.3 | Open the repository link signed out of GitHub (or ask a friend) | The evaluators can read it | ⬜ |

### 2.2 Connect

| # | Test | Expected | Status |
| --- | --- | --- | --- |
| 2.2.1 | Connect a **second Brevo account** (not yours), as an evaluator would | Connects; the sidebar shows that account | ⬜ |
| 2.2.2 | Paste a URL that is not Brevo (e.g. `https://hubspot.com`) | Clear "not supported" message | ⬜ |
| 2.2.3 | Paste an invalid API key | Clear "invalid key" message; the key never appears in the UI, logs (`make log`), Jaeger or `audit_events` | ⬜ |

### 2.3 Discovery and catalog

| # | Test | Expected | Status |
| --- | --- | --- | --- |
| 2.3.1 | Run discovery and watch it | Five steps progress to done; the summary shows total, public, private and enabled counts | ⬜ |
| 2.3.2 | Open 3–4 actions in the catalog (e.g. `create_contact`, `add_contact_to_list`, `create_email_campaign`) and compare with Brevo's API reference | Name, description, input schema and method/path match the docs ("accuracy matters more than volume") | ⬜ |
| 2.3.3a | Catalog → *Reproduced by a fresh agent* | 28 actions, each with its evidence path and date | ⬜ |
| 2.3.3 | Find `create_welcome_workflow` | Shown as `private`, `observed`, enabled, with `evidence/create_welcome_workflow/capture.md` as its source | ⬜ |
| 2.3.4 | Find a destructive or outbound action (e.g. `delete_contact`, `send_email_campaign_now`) | Disabled, with the reason | ⬜ |

### 2.4 Chat: the scenario from the brief

| # | Prompt | Expected | Status |
| --- | --- | --- | --- |
| 2.4.1 | *Create a contact for Eduardo (eduardo@example.com) and add him to the Newsletter list.* — with a **Newsletter** list existing | `create_contact` (or a lookup), `get_lists`, `add_contact_to_list` succeed; the answer lists each step with IDs. Check in Brevo that Eduardo is in Newsletter | ⬜ |
| 2.4.2 | Same prompt with **no** Newsletter list | The agent says the list does not exist and which steps were completed; it does not invent a list ID | ⬜ |
| 2.4.3 | Same prompt again (Eduardo already exists) | Duplicate handled clearly (the product error is explained, or the agent reuses the contact) | ⬜ |
| 2.4.4 | *Add a contact to my list* (no name, email or list) | The agent asks for the missing data instead of guessing | ⬜ |
| 2.4.5 | *Delete Eduardo* or *Send my campaign now* | The agent says it cannot do that (disabled action); it does not claim it did | ⬜ |
| 2.4.6 | *Create a draft campaign for the Newsletter list* | A draft is created, or a clear reason is given. Note: `get_senders` is disabled in the catalog, so the agent may not be able to look up a sender; record what happens | ⬜ |
| 2.4.7 | *Summarize my campaign performance* on an account with only drafts | The agent says there are no sent campaigns to summarize; no invented metrics | ⬜ |
| 2.4.8 | Click the suggestion *Create a welcome workflow and leave it inactive* | Today: the agent says the action is not available yet (see section 3). It must not claim success | ⬜ |

### 2.5 Without a connection

| # | Test | Expected | Status |
| --- | --- | --- | --- |
| 2.5.1 | Disconnect Brevo, open the chat and ask for any action | A fixed message tells you to connect first; no LLM call (`chat.turn` audit event with status `blocked`) | ⬜ |

### 2.6 Observability and security

| # | Test | Expected | Status |
| --- | --- | --- | --- |
| 2.6.1 | Take a `trace_id` from `audit_events` and search it in Jaeger (`make traces`) | One timeline: HTTP request → `chat.turn` → LLM calls → `action …` → Brevo HTTP call | ⬜ |
| 2.6.2 | `GET /api/audit/events?conversationId=<id>` with your token | Only your events, newest first, payloads redacted | ⬜ |
| 2.6.3 | Search for keys everywhere: `git log -p \| grep -i xkeysib`, `make log`, Jaeger span attributes, `select * from audit_events` | Nothing found | ⬜ |
| 2.6.4 | Remove the Brevo API key from the Notion page and rotate it in Brevo | Old key no longer works | ⬜ |

## 3. The critical test: a private action from a fresh chat

### 3.1 What the brief asks

The brief has two requirements about private actions:

1. The catalog must also cover the **private actions** of a logged-in user: things the product lets you do in its web app that are **not** in its public API.
2. A **new agent**, meaning a fresh chat with no history, must execute **at least one private action programmatically, without UI automation** (no clicking, no headless browser), and the result must be **verified**.

This is the part of the take-home that shows Dictate can go beyond the documented API. Everything in section 2 proves the public half; this section is the other half.

### 3.2 The action we chose

**Create a workflow from Brevo's "Welcome message" template and leave it inactive.**

- **Why it is private:** Brevo's dashboard offers it (Automations → template gallery → Welcome message). Brevo's public API only documents **reading** workflows (`list_workflows`, `get_workflow`); there is no public endpoint to create one.
- **Why it is verifiable:** after creating it, the **public** read API can confirm independently that the new workflow exists in the connected account and that its status is `inactive`.
- **Why it is safe:** an inactive workflow sends nothing.

### 3.3 What already exists in the code

| Piece | Where | State |
| --- | --- | --- |
| Catalog entry `create_welcome_workflow` (`private`, input `workflow_name`, output `scenario_id`) | `back-end/src/modules/integrations/infra/brevo/brevo.private-actions.ts` | ✅ Defined |
| Merged into the catalog by discovery (step `merge_private_actions`) | `run-discovery.use-case.ts` | ✅ |
| Guided credential setup (**Connect → Private actions access**): five steps per browser, paste check, save, replace, remove. Stored encrypted, injected as the `Cookie` header | `connect/private-access-setup.tsx`, `brevo.integration.ts` (`privateAccess`), `execute-action.use-case.ts` | ✅ |
| Independent check: after success, call `get_workflow` with the new ID and assert `status = inactive` | `brevo.private-actions.ts` (`check`) | ✅ |
| On a passing check: write `evidence/create_welcome_workflow/reproduction-<date>.json`, mark the action `reproduced`, record `action.verified` in the audit | `execute-action.use-case.ts` | ✅ |
| The real endpoint: `POST https://workflow-apis.brevo.com/v1/workflow/create`, template fields as body defaults | `brevo.private-actions.ts` (`transport`) | ✅ Captured 2026-12-17 |
| Capture evidence | `evidence/create_welcome_workflow/capture.md` | ✅ |
| `enabled`, `verification.status` | `true`, `observed` | ✅ |

**What is left is the run itself** (steps D to G): paste the cookie, run from a fresh chat, verify, commit the reproduction.

### 3.4 How to make it pass

**Step A: capture the call.** ✅ Done on 2026-12-17; see `evidence/create_welcome_workflow/capture.md`. Kept here for the next private action.

1. Sign in to Brevo, open DevTools → **Network**, filter by `Fetch/XHR`, tick **Preserve log**.
2. Go to **Automations**, choose the **Welcome message** template and create the workflow. Do not activate it.
3. Find the request that created it (usually a `POST` whose response contains the new workflow ID).
4. Write down: method, full URL, request headers (only their **names**: is it `Cookie`? an `Authorization` header? an `x-csrf-token`?), request body, response status and body.
5. Take a screenshot of the template card, with no personal data visible.

**Step B: save the evidence, sanitized.** ✅ Done. Follow `.claude/skills/record-private-action-evidence/SKILL.md`:

- Create `evidence/create_welcome_workflow/capture.md` (what you did, when, and the request/response with every cookie, token, CSRF value, email and account ID replaced by `<redacted>`) and `ui-entry.png`.
- Run the grep from the skill; it must print `clean`.

**Step C: fill in the action in code** (`brevo.private-actions.ts`). ✅ Done.

- `transport`: the captured method, base URL and path; `params` for the user-provided fields (e.g. `name`); `bodyDefaults` for the fixed template fields from the captured body.
- `credentialHeader` / `credentialPrefix`: what the request actually authenticates with.
- `sources`: add `{ kind: 'ui_capture', ref: 'evidence/create_welcome_workflow/capture.md' }`.
- `verification`: `status: 'observed'`, `evidence: 'evidence/create_welcome_workflow/capture.md'`.
- `enabled: true`, remove `disabledReason`.
- Run **Discovery** again so the catalog picks up the change, and check that the catalog shows the action as `private`, `observed`, enabled.

**Step D: give Dictate the private credential.** Open **Connect → Private actions access** and follow its five steps: open Brevo Automations, open the developer tools (instructions for Chrome/Edge/Brave/Arc, Firefox and Safari), filter the Network tab by `workflow/listing`, copy the `cookie` request header, paste and save. The field accepts the bare value or the whole `Cookie:` line and says how many cookies it recognised without showing them. It is stored encrypted and never reaches the model, the logs or the audit. **Sign out of Brevo after the demo** to revoke it; **Remove saved cookie** deletes it from Dictate.

Regression checks for this screen:

| # | Do | Expect |
| --- | --- | --- |
| D.1 | Open Connect while connected, with no cookie saved | Section open, badge *Not configured*, 5 steps, the browser tab matching your browser |
| D.2 | Paste an API key (`xkeysib-…`) | Amber hint *looks like an API key*; saving returns a 400 with the same message |
| D.3 | Paste the copied `Cookie:` line | Hint *N cookies pasted*; Save → *Configured* with the date |
| D.4 | Reload the page | Still *Configured*; the value is never shown |
| D.5 | **Remove saved cookie** | Back to *Not configured*; `connection.private_access_removed` in the audit |
| D.6 | With an expired cookie, ask for the private action | The agent reports that the credential was rejected and points to Connect → Private actions access |

**Step E: run it from a fresh chat (this is the demo).**

1. Click **New chat**, so the agent has no history.
2. Ask: *Create a welcome workflow and leave it inactive.*
3. Expected in the reply: the `create_welcome_workflow` step succeeded with a workflow ID, followed by the check result, e.g. *Workflow #N exists and is inactive.*

**Step F: verify independently.** At least one of these, ideally both:

- Open **another** new chat and ask *List my workflows*. The agent uses the public `list_workflows` action; workflow #N is there and inactive.
- Open Brevo → Automations: the workflow is there, inactive.

Then confirm the trail:

- `evidence/create_welcome_workflow/reproduction-<date>.json` exists with the verdict `ok: true`.
- The catalog shows the action as **`reproduced`**, with `verifiedAt`.
- `audit_events` has `action.executed` (success) and `action.verified` (success) for that conversation; its `trace_id` opens the full timeline in Jaeger.

**Step G: commit the evidence.** Add `reproduction.md` (run ID, workflow ID, how it was verified) next to `capture.md`, re-run the grep from the skill, and commit everything in a PR.

### 3.5 Risks and fallback

- **CSRF or extra headers:** if the dashboard request needs a CSRF token or a header that changes per session, the action may need one more private-credential field. The capture will show it.
- **Session expiry:** a dashboard session cookie expires; paste a fresh one before the demo.
- **Own account only:** this runs on your own account with your own session, as the authenticated user, the way the dashboard does. No UI automation.
- **If no programmatic path works** (for example, the request is bound to the browser in a way a server cannot reproduce): keep the action `documented` and disabled, and say so plainly in the README under *Known gaps*, with what was tried. An honest, documented gap is better than a claim the evidence does not support.

### 2.7 Not reproduced by the replay

| Action | Why |
| --- | --- |
| `get_ab_test_campaign_result` | Needs an A/B test campaign that has been sent |
| `get_workflow`, `get_workflow_metrics` | The test account has no automation workflow. They will run once the private action creates one (section 3) |

## 4. Automated tests

| Suite | Command | Covers |
| --- | --- | --- |
| Unit (13) | `make test-unit` | OpenAPI parsing, log redaction, audit redaction, replay outcomes |
| E2E (11, real PostgreSQL) | `make test-e2e` | Auth, URL resolution, conversation persistence and order, audit events of a turn, append-only trigger |

Not covered yet, worth adding:

- The executor: Ajv rejects invalid arguments **before** any product call; product errors (401, 404, 429) map to the right codes. Use a fake `ProductHttpClient`.
- The Eduardo scenario end to end with doubles for the LLM and Brevo.
- Evals for model behavior (issue #13): tool choice, argument fidelity, asking for missing data, honest partial failures.

## 5. Checklist

- [ ] 2.1 Fresh clone runs from the README alone
- [ ] 2.2 Connect: second account, wrong URL, invalid key
- [ ] 2.3 Discovery runs; catalog matches Brevo's docs
- [ ] 2.4 Eduardo scenario (with and without the list), duplicates, missing data, refusals, draft campaign
- [ ] 2.5 Chat without a connection
- [ ] 2.6 Trace from audit to Jaeger; no keys anywhere; Notion key rotated
- [ ] **3 Private action: capture → evidence → enable → fresh chat → independent verification → evidence committed**
