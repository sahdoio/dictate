import { Injectable } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { env } from '#config/env.js';
import type { ReplayReport } from '#modules/ai-platform/application/replay-catalog.use-case.js';
import { ReplayReportStore } from '#modules/ai-platform/application/ports/replay-report-store.port.js';

const ICON = { reproduced: '✅', failed: '❌', skipped: '⏭️' } as const;
const cell = (text: string | undefined) => (text ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** Writes evidence/replay/<runId>/report.json and a readable summary.md. */
@Injectable()
export class FsReplayReportStore extends ReplayReportStore {
  save(report: ReplayReport): string {
    const dir = join(env().EVIDENCE_DIR, 'replay', report.runId);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);

    const t = report.totals;
    const rows = report.results.map(
      (r) => `| \`${r.actionId}\` | ${ICON[r.outcome]} ${r.outcome} | ${cell(r.prompt)} | ${cell(r.toolCalls?.map((c) => `${c.actionId}:${c.status}`).join(', '))} | ${cell(r.detail)} |`,
    );
    const summary = [
      `# Fresh-agent replay ${report.runId}`,
      '',
      `Product: ${report.product} · Model: ${report.model} · Started: ${report.startedAt} · Finished: ${report.finishedAt}`,
      '',
      `Each row ran in a **new conversation** (a fresh agent with no history) through the app's chat. An action is **reproduced** when the agent called it successfully and the independent public read, when defined, confirmed the result. Objects created by this run are named \`${report.tag}…\`.`,
      '',
      `**${t.reproduced} reproduced · ${t.failed} failed · ${t.skipped} skipped** (${t.cases} cases)`,
      '',
      '| Action | Outcome | Request to the fresh agent | Tools called | Detail |',
      '| --- | --- | --- | --- | --- |',
      ...rows,
      '',
      'Prompts are redacted (emails masked); the agent\'s answers are not stored, since they can echo account data. Full data: `report.json`.',
      '',
    ].join('\n');
    writeFileSync(join(dir, 'summary.md'), summary);
    return `evidence/replay/${report.runId}/summary.md`;
  }
}
