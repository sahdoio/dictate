import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CheckResult, EvalCase } from './eval-case.js';

export type RunResult = {
  pass: boolean;
  ms: number;
  checks: (CheckResult & { name: string })[];
  error?: string;
  /** The agents' replies and tools, kept for failed runs so a reader can tell an agent error from a wrong check. */
  transcript?: { user: string; reply: string; tools: string[] }[];
};
export type CaseResult = { id: string; title: string; runs: RunResult[]; passRate: number };

/** Writes report.json and summary.md under evidence/evals/<runId>/ and returns the folder. */
export function writeReport(runId: string, meta: { model: string; repeat: number; minPassRate: number }, results: CaseResult[]): string {
  const dir = resolve(import.meta.dirname, '../../evidence/evals', runId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'report.json'), `${JSON.stringify({ runId, ...meta, results }, null, 2)}\n`);

  const passed = results.filter((r) => r.passRate >= meta.minPassRate).length;
  const runs = results.flatMap((r) => r.runs);
  const lines = [
    `# Agent evals ${runId}`,
    '',
    `Model: ${meta.model} · ${meta.repeat} run(s) per case · a case passes at ≥ ${Math.round(meta.minPassRate * 100)}% of its runs.`,
    '',
    'Each run is a new conversation with the real agents, prompts and action executor. Brevo is a double: nothing reaches a real account, and the checks read what the agents asked Brevo to do and what they answered.',
    '',
    `**${passed}/${results.length} cases pass** · ${runs.filter((r) => r.pass).length}/${runs.length} runs pass · median run ${median(runs.map((r) => r.ms))} ms`,
    '',
    '| Case | Pass rate | Failed checks (first failing run) |',
    '| --- | --- | --- |',
    ...results.map((r) => {
      const failed = r.runs.find((run) => !run.pass);
      const why = failed ? (failed.error ?? failed.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`).join('; ')) : '';
      return `| \`${r.id}\` ${r.title} | ${r.runs.filter((x) => x.pass).length}/${r.runs.length} | ${why.replace(/\|/g, '\\|')} |`;
    }),
    '',
  ];
  writeFileSync(resolve(dir, 'summary.md'), lines.join('\n'));
  return dir;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export const selected = (cases: EvalCase[], only: string | undefined) =>
  only ? cases.filter((c) => only.split(',').map((s) => s.trim()).includes(c.id)) : cases;
