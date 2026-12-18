import * as ls from 'langsmith/vitest';
import { brevoCases } from './brevo.cases.js';
import { deterministicScores, failingCases, semanticJudges, trajectoryScores, type Score, type Verdict } from './evaluators.js';
import { runCase } from './harness.js';
import { evalClient, experimentMetadata } from './langsmith-client.js';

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

ls.describe(
  'dictate-agents',
  () => {
    // The SDK records each repetition as its own run; the gate reads them together, so a case
    // passes when enough of its runs pass, and a failing case makes the command exit non-zero.
    afterAll(() => {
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
          const { turns, ms } = await runCase(c);
          ls.logOutputs({
            replies: turns.map((t) => t.reply.content),
            toolCalls: turns.map((t) => (t.reply.toolCalls ?? []).map((call) => `${call.agentId ?? '?'} → ${call.actionId}: ${call.status}`)),
            productRequests: turns.map((t) => t.requests.map((r) => `${r.method} ${r.path} ${r.status}`)),
            latencyMs: ms,
          });

          const scores: Score[] = [...deterministicScores(c, turns), ...(await trajectoryScores(c, turns)), ...(judge ? await judge(turns) : [])];
          for (const s of scores.filter((x) => !x.logged)) ls.logFeedback({ key: s.key, score: s.score, comment: s.comment });

          const gate = scores.filter((s) => s.gate);
          const pass = gate.every((s) => s.score === 1);
          if (!pass) console.warn(`[${c.id}] failed: ${gate.filter((s) => s.score !== 1).map((s) => s.comment).join('\n')}`);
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
