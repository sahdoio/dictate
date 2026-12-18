import { relative, resolve } from 'node:path';
import { env } from '#config/env';
import { newId } from '#shared/domain/ids';
import { brevoCases } from './brevo.cases.js';
import { runCase } from './harness.js';
import { selected, writeReport, type CaseResult } from './report.js';

await import('#config/load-env');

const REPEAT = Number(process.env.EVAL_REPEAT ?? 3);
const MIN_PASS_RATE = Number(process.env.EVAL_MIN_PASS_RATE ?? 0.66);
const cases = selected(brevoCases, process.env.EVAL_ONLY);
const results: CaseResult[] = [];
const runId = newId('eval');

describe('Dictate agents (real model, Brevo double)', () => {
  afterAll(() => {
    if (!results.length) return;
    const dir = writeReport(runId, { model: env().LLM_MODEL, repeat: REPEAT, minPassRate: MIN_PASS_RATE }, results);
    console.log(`\nEval report: ${relative(resolve(import.meta.dirname, '../..'), dir)}/summary.md`);
  });

  it.each(cases.map((c) => [c.id, c] as const))('%s', async (_id, c) => {
    const result: CaseResult = { id: c.id, title: c.title, runs: [], passRate: 0 };
    for (let i = 0; i < REPEAT; i++) {
      try {
        const { turns, ms } = await runCase(c);
        const checks = c.checks.map((check) => ({ name: check.name, ...check.run(turns) }));
        const pass = checks.every((x) => x.pass);
        const transcript = turns.map((t) => ({ user: t.user, reply: t.reply.content, tools: (t.reply.toolCalls ?? []).map((c) => `${c.actionId}:${c.status}`) }));
        result.runs.push({ pass, ms, checks, ...(pass ? {} : { transcript }) });
      } catch (err) {
        result.runs.push({ pass: false, ms: 0, checks: [], error: (err as Error).message });
      }
    }
    result.passRate = result.runs.filter((r) => r.pass).length / result.runs.length;
    results.push(result);
    const failures = result.runs.flatMap((r) => r.error ? [r.error] : r.checks.filter((x) => !x.pass).map((x) => `${x.name}: ${x.detail}`));
    expect(result.passRate, [...new Set(failures)].join('\n')).toBeGreaterThanOrEqual(MIN_PASS_RATE);
  });
});
