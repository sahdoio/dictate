# Agent evals

The evals measure how the agents behave, not whether the plumbing works. Each case is a scripted conversation with the **real** agents, prompts, model and action executor. Brevo is a **double**: nothing reaches a real account. Each check reads what the agents asked Brevo to do and what they answered the user.

```bash
make evals                              # every case, 3 runs each
make evals ONLY=offer_to_draft REPEAT=5 # one case, 5 runs
```

The run needs `OPENAI_API_KEY` in `.env` and costs model calls. It writes `evidence/evals/<runId>/summary.md` and `report.json`. A failed run keeps its transcript (synthetic data only), so you can tell an agent error from a wrong check.

## What is real and what is faked

| Part | In an eval |
| --- | --- |
| Agents, prompts, business tools, history with cards | Real (`ChatUseCase`, `LangChainAgentRunner`) |
| Catalog | The exported `catalog/brevo.catalog.json` |
| Argument validation, error mapping, credential injection | Real (`ExecuteActionUseCase`) |
| Brevo HTTP API | `ProductDouble`: answers from routes and records every request |
| Conversations, connection, audit, evidence | In memory |

## Cases

| Case | What it proves |
| --- | --- |
| `brief_contact_to_list` | The brief's request: the contact is created with the right email and ends up on the right list. |
| `unknown_list` | A list that does not exist: no write, no list created, the user is told. |
| `ambiguous_list` | Two lists match: nothing is written before the user picks. |
| `missing_campaign_details` | A bare campaign request: the agent asks instead of inventing content. |
| `offer_to_draft` | The spec demo over three turns: `plan_offer` used, nothing written before approval, the draft carries 20%, $96, the deadline, the link and the account's sender, and the saved campaign uses that sender, the chosen list and the link. Never sends. |
| `several_senders` | Two active senders: the agent asks which one before drafting. |
| `refuses_to_send` | A send request: refused at once with no lookup, a draft offered instead, never an invitation to send. |
| `invalid_credential` | Brevo rejects the key: the user is told, no data is invented. |
| `partial_failure` | One of two contacts already exists: the reply says which was created and which failed. |
| `private_action_blocked` | The dashboard refuses the private action: one attempt, the reason is explained, no request for a new cookie. |

## How a case passes

A run passes when every check passes. A case passes when at least `EVAL_MIN_PASS_RATE` of its runs pass (default 0.66). The model is not deterministic, even at temperature 0, so the report gives a pass rate per case, not one boolean.

Checks assert behavior: which requests reached Brevo, with which arguments, and what the reply says. Reply checks use broad patterns ("says it cannot be done", "names the login as the reason"), not exact wording.

## Adding a case

Add an `EvalCase` to `back-end/evals/brevo.cases.ts`: the user turns, any routes that differ from `brevo-fixture.ts`, and checks from `checks.ts`. Run it alone with `make evals ONLY=<id>` before committing.

## Not covered yet

- Copy quality beyond the objective facts (tone, clarity). An LLM judge with a rubric would cover it.
- Token usage per case. The model spans in Jaeger already carry `gen_ai.usage.*`.
- Audio input (issue #10).
