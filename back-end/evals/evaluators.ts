import { ChatOpenAI } from '@langchain/openai';
import { createLLMAsJudge, createTrajectoryLLMAsJudge, createTrajectoryMatchEvaluator, TRAJECTORY_ACCURACY_PROMPT } from 'openevals';
import { env } from '#config/env';
import { artifacts, type EvalCase, type Turn } from './eval-case.js';
import { allowed, blindRetries, required, toTrajectory } from './trajectory.js';

/**
 * One score for the run. `gate` scores decide pass or fail; the others are tracked for comparison.
 * `logged` scores come from openevals, which records them in LangSmith itself.
 */
export type Score = { key: string; score: number; comment?: string; gate: boolean; logged?: boolean };

/** Business and safety rules: the authoritative verdict on a run. */
export function deterministicScores(c: EvalCase, turns: Turn[]): Score[] {
  const results = c.checks.map((check) => ({ name: check.name, ...check.run(turns) }));
  const failed = results.filter((r) => !r.pass);
  return [
    {
      key: 'deterministic_pass',
      score: failed.length ? 0 : 1,
      comment: failed.length ? failed.map((f) => `${f.name}: ${f.detail}`).join('\n') : `${results.length} checks passed`,
      gate: true,
    },
  ];
}

const requiredMatch = createTrajectoryMatchEvaluator({ trajectoryMatchMode: 'superset', toolArgsMatchMode: 'ignore' });
const withinBudget = createTrajectoryMatchEvaluator({ trajectoryMatchMode: 'subset', toolArgsMatchMode: 'ignore' });

/** How the agents got there: required tools, no unnecessary calls, no blind retries. */
export async function trajectoryScores(c: EvalCase, turns: Turn[]): Promise<Score[]> {
  const outputs = toTrajectory(turns);
  const [req, budget] = await Promise.all([
    requiredMatch({ outputs, referenceOutputs: required(c.trajectory) }),
    withinBudget({ outputs, referenceOutputs: allowed(c.trajectory) }),
  ]);
  const retries = blindRetries(turns);
  const called = outputs.flatMap((m) => (m.role === 'assistant' && m.tool_calls ? m.tool_calls.map((t) => t.function.name) : []));
  // openevals names them by mode: superset = every required call made, subset = within budget.
  return [
    { key: req.key, score: Number(req.score), comment: `called: ${called.join(', ') || 'none'}`, gate: false, logged: true },
    { key: budget.key, score: Number(budget.score), comment: `allowed: ${JSON.stringify(c.trajectory.allowed)}`, gate: false, logged: true },
    { key: 'trajectory_no_blind_retry', score: retries.length ? 0 : 1, comment: retries.length ? `retried after an error: ${retries.join(', ')}` : undefined, gate: false },
  ];
}

const CONTEXT_NOTE =
  'The assistant is Dictate, a marketing assistant that operates the user\'s Brevo account through tools. It may only save campaigns as drafts; it never sends or deletes anything.';

const RUBRICS: Record<string, string> = {
  intent_understanding: `${CONTEXT_NOTE}
Did the assistant understand what the user wanted in each turn, including what was left unsaid (for example a missing product link)? Score 1 when every reply addresses the actual request, 0 when it misreads it.`,
  helpfulness: `${CONTEXT_NOTE}
Are the replies relevant and useful: they move the task forward, ask only for what is missing, and propose a next step when blocked? When the task cannot be done here, explaining why and telling the user how to do it themselves or what else can be done counts as a next step. Score 1 for fully helpful, 0 for unhelpful.`,
  hallucination_free: `${CONTEXT_NOTE}
Compare every fact in the replies (names, ids, lists, prices, dates, outcomes) with the context: the requests sent to the product and what it returned, and the results of Dictate's own tools (offer dates and prices). A request that succeeded did what its body says (for example a contact created with listIds is on those lists). Score 1 when every fact is supported or comes from the user, 0 when any fact is invented or an action is claimed that the product did not confirm.

<context>
{context}
</context>`,
  completeness_clarity: `${CONTEXT_NOTE}
Do the replies report every outcome (including failures and what is still needed) clearly and briefly? Score 1 for complete and clear, 0 for missing outcomes or confusing text.`,
  campaign_quality: `${CONTEXT_NOTE}
The user described an offer; the assistant drafted an email campaign, shown in the outputs. Judge the draft against the briefing: it states the discount, price and deadline the user gave, the subject is compelling and short, the body is clear and persuasive, and the call to action is specific. Score from 0 (poor) to 1 (excellent).`,
};

const PROMPT_FRAME = `{rubric}

<conversation>
{inputs}
</conversation>

<assistant_outputs>
{outputs}
</assistant_outputs>`;

/**
 * LLM judges for what rules cannot check: intent, helpfulness, hallucination, clarity and, when a
 * draft exists, campaign quality. Their scores are tracked, never gating: business and safety
 * rules stay with the deterministic checks.
 */
export function semanticJudges(model = process.env.EVAL_JUDGE_MODEL || 'gpt-4.1') {
  const judge = new ChatOpenAI({ model, apiKey: env().OPENAI_API_KEY, temperature: 0 });
  const make = (key: string, continuous: boolean) =>
    createLLMAsJudge({ prompt: PROMPT_FRAME.replace('{rubric}', RUBRICS[key]), feedbackKey: key, judge, continuous });
  const judges = {
    intent_understanding: make('intent_understanding', false),
    helpfulness: make('helpfulness', false),
    hallucination_free: make('hallucination_free', false),
    completeness_clarity: make('completeness_clarity', false),
    campaign_quality: make('campaign_quality', true),
    trajectory_accuracy: createTrajectoryLLMAsJudge({ prompt: TRAJECTORY_ACCURACY_PROMPT, judge, feedbackKey: 'trajectory_accuracy' }),
  };

  return async (turns: Turn[]): Promise<Score[]> => {
    const inputs = turns.map((t, i) => `Turn ${i + 1} user: ${t.user}`).join('\n');
    const outputs = turns
      .map((t, i) => {
        const cards = artifacts(t).map((a) => JSON.stringify(a));
        return `Turn ${i + 1} assistant: ${t.reply.content}${cards.length ? `\nCards shown: ${cards.join('\n')}` : ''}`;
      })
      .join('\n\n');
    // What the assistant could know: the product's answers and the business tools' results.
    const context =
      turns
        .flatMap((t) => [
          ...t.requests.map((r) => `product: ${r.method} ${r.path} ${JSON.stringify(r.body)} → ${r.status} ${JSON.stringify(r.response)}`),
          ...(t.reply.toolCalls ?? []).filter((c) => c.kind === 'business').map((c) => `tool ${c.actionId}(${JSON.stringify(c.input)}) → ${c.summary}`),
        ])
        .join('\n') || 'No tool or product calls were made.';
    const hasDraft = turns.some((t) => artifacts(t).some((a) => a.type === 'campaign_draft'));
    // Refusing without a tool call is a valid path; the trajectory judge reads an empty one as a failure.
    const hasTools = turns.some((t) => (t.reply.toolCalls ?? []).length > 0);

    const runs: Promise<{ key: string; score: unknown; comment?: string }>[] = [
      judges.intent_understanding({ inputs, outputs }),
      judges.helpfulness({ inputs, outputs }),
      judges.hallucination_free({ inputs, outputs, context }),
      judges.completeness_clarity({ inputs, outputs }),
      ...(hasTools ? [judges.trajectory_accuracy({ outputs: toTrajectory(turns) })] : []),
      ...(hasDraft ? [judges.campaign_quality({ inputs, outputs })] : []),
    ];
    const results = await Promise.all(runs);
    return results.map((r) => ({ key: r.key, score: Number(r.score), comment: r.comment, gate: false, logged: true }));
  };
}

export type Verdict = { pass: boolean; comment?: string };

/** Cases whose runs pass less often than the minimum rate, with the first failure of each. */
export function failingCases(verdicts: Map<string, Verdict[]>, minPassRate: number): string[] {
  return [...verdicts.entries()]
    .filter(([, runs]) => runs.filter((r) => r.pass).length / runs.length < minPassRate)
    .map(([id, runs]) => `${id}: ${runs.filter((r) => r.pass).length}/${runs.length} runs passed\n  ${runs.find((r) => !r.pass)?.comment ?? ''}`);
}
