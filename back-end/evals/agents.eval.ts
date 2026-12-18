import { takeUsage, type Usage } from './evaluators/usage.js';
import * as ls from 'langsmith/vitest';
import { brevoCases } from './cases/brevo.cases.js';
import { semanticJudges } from './evaluators/judges.js';
import { deterministicScores, failingCases, trajectoryScores, usageScores, type Score, type Verdict } from './evaluators/scores.js';
import { runCase } from './harness/run-case.js';
import { evalClient, experimentMetadata } from './langsmith/client.js';

await import('#config/load-env');

const REPEAT = Number(process.env.EVAL_REPEAT || 3);
const MIN_PASS_RATE = Number(process.env.EVAL_MIN_PASS_RATE || 0.66);
const JUDGES = process.env.EVAL_JUDGES !== 'false';
const JUDGE_MODEL = process.env.EVAL_JUDGE_MODEL || 'gpt-4.1';
const only = process.env.EVAL_ONLY?.split(',').map((s) => s.trim()).filter(Boolean);
const cases = only?.length ? brevoCases.filter((c) => only.includes(c.id)) : brevoCases;
const judge = JUDGES ? semanticJudges(JUDGE_MODEL) : undefined;

/** Deterministic verdict of every run, per case, for the pass-rate gate. */
const verdicts = new Map<string, Verdict[]>();
const usages: Usage[] = [];

ls.describe(
  'dictate-agents',
  () => {
    // The SDK records each repetition as its own run; the gate reads them together, so a case
    // passes when enough of its runs pass, and a failing case makes the command exit non-zero.
    afterAll(() => {
      const total = usages.reduce(
        (a, u) => ({ calls: a.calls + u.modelCalls, input: a.input + u.inputTokens, output: a.output + u.outputTokens, cost: a.cost + (u.costUsd ?? 0) }),
        { calls: 0, input: 0, output: 0, cost: 0 },
      );
      console.log(
        `Agents: ${total.calls} model calls, ${total.input} input + ${total.output} output tokens, about $${total.cost.toFixed(4)} over ${usages.length} runs (judges not included).`,
      );
      const failing = failingCases(verdicts, MIN_PASS_RATE);
      if (failing.length) throw new Error(`Cases below the ${Math.round(MIN_PASS_RATE * 100)}% pass rate:\n${failing.join('\n')}`);
    });

    for (const c of cases) {
      ls.test(
        c.id,
        {
          inputs: { turns: c.turns },
          referenceOutputs: { expectation: c.title, trajectory: c.trajectory },
          config: { repetitions: REPEAT },
        },
        async () => {
          takeUsage();
          const { turns, ms } = await runCase(c);
          const usage = takeUsage();
          usages.push(usage);
          ls.logOutputs({
            replies: turns.map((t) => t.reply.content),
            toolCalls: turns.map((t) => (t.reply.toolCalls ?? []).map((call) => `${call.agentId ?? '?'} → ${call.actionId}: ${call.status}`)),
            productRequests: turns.map((t) => t.requests.map((r) => `${r.method} ${r.path} ${r.status}`)),
            latencyMs: ms,
            usage,
          });

          const scores: Score[] = [
            ...deterministicScores(c, turns),
            ...usageScores(c, usage),
            ...(await trajectoryScores(c, turns)),
            ...(judge ? await judge(turns) : []),
          ];
          for (const s of scores.filter((x) => !x.logged)) ls.logFeedback({ key: s.key, score: s.score, comment: s.comment });

          const gate = scores.filter((s) => s.gate);
          const pass = gate.every((s) => s.score === 1);
          if (!pass) {
            const why = gate.filter((s) => s.score !== 1).map((s) => s.comment).join('\n');
            const replies = turns.map((t, i) => `  turn ${i + 1}: ${t.reply.content.replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
            console.warn(`[${c.id}] failed: ${why}\n${replies}`);
          }
          verdicts.set(c.id, [...(verdicts.get(c.id) ?? []), { pass, comment: gate.find((s) => s.score !== 1)?.comment }]);
        },
        10 * 60_000,
      );
    }
  },
  {
    client: evalClient,
    testSuiteName: 'dictate-agents',
    metadata: experimentMetadata({ repetitions: REPEAT, minPassRate: MIN_PASS_RATE, judgeModel: JUDGES ? JUDGE_MODEL : 'off', cases: cases.map((c) => c.id).join(',') }),
  },
);
