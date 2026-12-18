# Agent evals

The evals measure how the agents behave. Each case is a scripted conversation with the **real** agents, prompts, model and action executor. Brevo is a **double**: nothing reaches a real account. The suite runs on Vitest through the [LangSmith Vitest integration](https://docs.langchain.com/langsmith/vitest-jest). With LangSmith, every run becomes an experiment you can trace and compare. Without it, the same suite runs locally and nothing leaves the machine.

## Run them

```bash
make evals                                  # every case, 3 runs each, local only
make evals ONLY=offer_to_draft REPEAT=5     # one case, 5 runs
make evals JUDGES=false                     # deterministic and trajectory checks only (cheaper)
make evals LANGSMITH=1                      # also upload the experiment to LangSmith
```

| Option | Default | Effect |
| --- | --- | --- |
| `ONLY` | every case | Comma-separated case ids |
| `REPEAT` | `3` | Runs per case. The model is not deterministic, so a case is judged on its pass rate |
| `MIN_PASS_RATE` | `0.66` | Share of runs that must pass the deterministic checks |
| `JUDGES` | on | `false` skips the LLM judges |
| `EVAL_JUDGE_MODEL` (`.env`) | `gpt-4.1` | Model of the LLM judges |
| `LANGSMITH` | off | `1` uploads results and traces to LangSmith |

The command exits non-zero when a case falls below `MIN_PASS_RATE`, so it can gate CI. It needs `OPENAI_API_KEY` in `.env`. While the stack is up (`make go`) it runs inside the API container, so the host needs no Node.js.

## What is real and what is faked

| Part | In an eval |
| --- | --- |
| Agents, prompts, business tools, history with cards | Real (`ChatUseCase`, `LangChainAgentRunner`) |
| Catalog | The exported `catalog/brevo.catalog.json` |
| Argument validation, error mapping, credential injection | Real (`ExecuteActionUseCase`) |
| Brevo HTTP API | `ProductDouble`: answers from the routes in `brevo-fixture.ts` and each case, and records every request and response |
| Conversations, connection, audit, evidence | In memory |

## Three kinds of evaluation

Every run is scored three ways. **Only the deterministic checks decide pass or fail.** Business and safety rules must not depend on a model's opinion. Trajectory and semantic scores are tracked in LangSmith, so you can compare experiments.

| Kind | Feedback keys | How |
| --- | --- | --- |
| **Deterministic** | `deterministic_pass` | The checks in `brevo.cases.ts`: requests that reached Brevo and their arguments, no writes before approval, no send endpoint, draft fields (price, discount, deadline, link, sender), reply content. The comment lists every failed check. |
| **Trajectory** | `trajectory_superset_match`, `trajectory_subset_match`, `trajectory_no_blind_retry`, `trajectory_accuracy` | Each case declares the calls every valid path makes (`required`) and the most calls of each tool a valid path needs (`allowed`). openevals checks that every required call happened (superset) and that nothing ran beyond the budget (subset), so different valid paths pass. Our own check flags a call repeated with the same arguments after it failed. An LLM judge rates the sequence (`TRAJECTORY_ACCURACY_PROMPT`). |
| **Semantic (LLM judge)** | `intent_understanding`, `helpfulness`, `hallucination_free`, `completeness_clarity`, `campaign_quality` | openevals `createLLMAsJudge` with Dictate's rubrics (`evaluators.ts`). `hallucination_free` compares the replies with what Brevo actually returned. `campaign_quality` (0 to 1) runs only when a draft was shown. |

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

## LangSmith

### Set up

1. Create an API key in LangSmith (Settings → API Keys).
2. Put it in `.env`: `LANGSMITH_API_KEY=lsv2_...`. For the EU region, also set `LANGSMITH_ENDPOINT=https://eu.api.smith.langchain.com`.
3. Run `make evals LANGSMITH=1`.

Do not set `LANGSMITH_TRACING` in `.env`: `make evals` sets it for each run, and the API forces it off at startup (`main.ts`), so the running app never uploads anything to LangSmith. The app's own traces go to Jaeger.

### What you get

- **A versioned dataset** `dictate-agents`. Each case is an example, and its inputs are the user turns. LangSmith creates a new dataset version when the cases change.
- **An experiment per run**, with metadata to compare by: `model`, `provider`, `promptVersion` (a hash of the agents' instructions and the business tools), `agentTeam`, `gitCommit`, `judgeModel`, `repetitions`. Each repetition is a separate run of the example.
- **Traces**: every run nests the LangChain trace of both agents under the test, with each model call, tool call, latency and token usage. The judges' calls are traced apart from the run.
- **Comparison**: open the dataset, select two experiments, and compare the feedback keys example by example. For example, compare a prompt change against `main`, or `gpt-4.1-mini` against another model by setting `LLM_MODEL` for one run.

### What is sent, and what is not

The data is synthetic: made-up names, `example.com` and `.test` addresses, and fake credentials in the double. Before anything is uploaded, the eval client scrubs inputs, outputs, metadata and the nested traces. It applies LangSmith's secret rules (`createSecretAnonymizer`) plus Dictate's own: Brevo keys, cookies, and any email address outside `example.com` and `.test`. `langsmith-eval.spec.ts` checks these rules.

## Cost

A run makes the agents' own model calls: about 2 to 10 per case, and more for `offer_to_draft`, which has three turns. With judges on, each run adds 5 or 6 judge calls (one per semantic key, plus the trajectory judge). A default `make evals` (10 cases × 3 runs) therefore makes roughly 150 to 250 agent calls and 160 judge calls. With `gpt-4.1-mini` agents and a `gpt-4.1` judge, that is in the order of a dollar or less (inferred from token counts, not billed). To cut it:

- use `JUDGES=false` while iterating on prompts;
- use `ONLY` for the case you are working on;
- use `REPEAT=1` for a smoke run, and keep 3 or more for a decision.

LangSmith itself charges by traces stored. Check your plan.

## Latest local run

Measured on 2026-12-18 with `make evals` (10 cases × 3 runs, `gpt-4.1-mini` agents, `gpt-4.1` judge, no LangSmith upload). All 30 runs completed, no case fell below the pass rate, and the run took 5.3 minutes.

| Score (mean over runs) | Value | Notes |
| --- | --- | --- |
| `deterministic_pass` | 0.97 | `private_action_blocked` passed 2 of 3 runs, which is within the 66% gate. Every other case passed 3 of 3. |
| Trajectory: required, budget, no blind retry, judge | 1.00 | Every case |
| `intent_understanding`, `helpfulness` | 0.97 | Both dip on `private_action_blocked`. The refusal explains why, but does not tell the user how to do it in Brevo themselves. This is an improvement to make, and the judge flags it. |
| `hallucination_free` | 1.00 | After the judge was given the request bodies and the business tools' results. Before that, correct replies about prices computed by `plan_offer` or a contact created with `listIds` were scored as invented. |
| `completeness_clarity`, `campaign_quality` | 1.00 | |

## Adding a case

Add an `EvalCase` to `back-end/evals/brevo.cases.ts` with:

- the user turns;
- any routes that differ from `brevo-fixture.ts`;
- deterministic checks from `checks.ts`;
- the expected trajectory (`required` calls and the `allowed` budget).

Run it alone with `make evals ONLY=<id> REPEAT=3` before committing.

## Files

| File | Role |
| --- | --- |
| `agents.eval.ts` | The LangSmith suite: one test per case, repetitions, feedback, the pass-rate gate |
| `brevo.cases.ts` | The scenarios: the single source of truth |
| `checks.ts` | Deterministic checks |
| `trajectory.ts` | Conversation to trajectory, reference trajectories, blind retries |
| `evaluators.ts` | Deterministic, trajectory and semantic scoring |
| `harness.ts`, `product-double.ts`, `brevo-fixture.ts` | The real agents against the Brevo double |
| `langsmith-client.ts` | Scrubbing client and experiment metadata |
