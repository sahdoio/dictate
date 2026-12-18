import { createTrajectoryMatchEvaluator } from 'openevals';
import type { EvalCase, Turn } from '../types.js';
import { allowed, blindRetries, required, toTrajectory } from './trajectory.js';
import type { Usage } from './usage.js';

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

/** Tokens and cost of the agents in the run, and whether they stayed within the case's budget. */
export function usageScores(c: EvalCase, u: Usage): Score[] {
  const tokens = u.inputTokens + u.outputTokens;
  return [
    { key: 'model_calls', score: u.modelCalls, gate: false },
    { key: 'tokens_input', score: u.inputTokens, gate: false },
    { key: 'tokens_output', score: u.outputTokens, gate: false },
    ...(u.costUsd !== undefined ? [{ key: 'cost_usd', score: u.costUsd, gate: false }] : []),
    ...(c.maxTokens
      ? [{ key: 'within_token_budget', score: tokens <= c.maxTokens ? 1 : 0, comment: `${tokens} of ${c.maxTokens} tokens`, gate: false }]
      : []),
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

export type Verdict = { pass: boolean; comment?: string };

/** Cases whose runs pass less often than the minimum rate, with the first failure of each. */
export function failingCases(verdicts: Map<string, Verdict[]>, minPassRate: number): string[] {
  return [...verdicts.entries()]
    .filter(([, runs]) => runs.filter((r) => r.pass).length / runs.length < minPassRate)
    .map(([id, runs]) => `${id}: ${runs.filter((r) => r.pass).length}/${runs.length} runs passed\n  ${runs.find((r) => !r.pass)?.comment ?? ''}`);
}
