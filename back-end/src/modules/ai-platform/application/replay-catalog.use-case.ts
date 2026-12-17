import { BadRequestException, Injectable } from '@nestjs/common';
import { newId } from '#shared/domain/ids.js';
import { log } from '#shared/infra/logging/logger.js';
import { AuditTrail } from '#modules/audit/application/audit-trail.js';
import { redactString } from '#modules/audit/application/redact.js';
import { ExecuteActionUseCase } from '#modules/integrations/application/execute-action.use-case.js';
import { CatalogRepository } from '#modules/integrations/domain/catalog.repository.js';
import { ConnectionRepository } from '#modules/integrations/domain/connection.repository.js';
import { IntegrationRegistry } from '#modules/integrations/domain/integration-registry.js';
import type { ReplayCase, ReplayContext, ReplayRead, ReplayVerdict } from '#modules/integrations/domain/replay-case.js';
import { ChatUseCase } from './chat.use-case.js';
import { ReplayReportStore } from './ports/replay-report-store.port.js';

export type ReplayOutcome = 'reproduced' | 'failed' | 'skipped';

export type ReplayResult = {
  actionId: string;
  outcome: ReplayOutcome;
  /** Why it failed or was skipped, or what the independent check saw. */
  detail: string;
  prompt?: string;
  conversationId?: string;
  /** Every tool the fresh agent called, in order, with its status. The answer text is not kept: it can echo account data. */
  toolCalls?: { actionId: string; status: string }[];
  durationMs?: number;
};

export type ReplayReport = {
  runId: string;
  product: string;
  tag: string;
  startedAt: string;
  finishedAt: string;
  model: string;
  totals: Record<ReplayOutcome, number> & { cases: number };
  results: ReplayResult[];
};

const fill = (template: string, ctx: ReplayContext) => template.replace(/\{(\w+)\}/g, (_, key: string) => String(ctx[key] ?? `{${key}}`));

/** Context values read from the connected account (keys starting with "account") stay out of the evidence. */
const forEvidence = (ctx: ReplayContext): ReplayContext =>
  Object.fromEntries(Object.entries(ctx).map(([key, value]) => [key, key.startsWith('account') ? `<${key}>` : value]));

/**
 * Replays catalog actions with a fresh agent: each case opens a new conversation in the app and
 * asks for the action in plain language, through the same chat use case a user goes through. An
 * action is reproduced when the agent called it successfully and, when the case defines one, an
 * independent public read confirms the result. Reproduced actions are marked in the catalog with
 * the run's report as evidence.
 */
@Injectable()
export class ReplayCatalogUseCase {
  constructor(
    private readonly chat: ChatUseCase,
    private readonly executeAction: ExecuteActionUseCase,
    private readonly catalog: CatalogRepository,
    private readonly connections: ConnectionRepository,
    private readonly registry: IntegrationRegistry,
    private readonly audit: AuditTrail,
    private readonly reports: ReplayReportStore,
  ) {}

  async run(userId: string, options: { only?: string[]; model: string }): Promise<{ report: ReplayReport; path: string }> {
    const connection = this.connections.find(userId);
    if (!connection) throw new BadRequestException('Connect a product before replaying the catalog.');
    const integration = this.registry.get(connection.integrationId);
    const cases = (integration.replayCases ?? []).filter((c) => !options.only?.length || options.only.includes(c.actionId));

    const runId = newId('replay');
    const tag = `dictate-replay-${runId.slice(-6)}`;
    const ctx: ReplayContext = { tag, TAG: tag.toUpperCase().replace(/-/g, '_'), email: `${tag}@example.com` };
    const startedAt = new Date().toISOString();
    log('info', 'replay.started', { runId, cases: cases.length });

    const results: ReplayResult[] = [];
    for (const replayCase of cases) {
      const result = await this.replay(userId, runId, replayCase, ctx);
      log(result.outcome === 'failed' ? 'warn' : 'info', 'replay.case', { runId, actionId: result.actionId, outcome: result.outcome });
      results.push(result);
    }

    const count = (o: ReplayOutcome) => results.filter((r) => r.outcome === o).length;
    const report: ReplayReport = {
      runId,
      product: integration.id,
      tag,
      startedAt,
      finishedAt: new Date().toISOString(),
      model: options.model,
      totals: { cases: results.length, reproduced: count('reproduced'), failed: count('failed'), skipped: count('skipped') },
      results,
    };
    const path = this.reports.save(report);

    for (const r of results.filter((x) => x.outcome === 'reproduced')) {
      const action = this.catalog.find(r.actionId);
      if (!action) continue;
      this.catalog.updateVerification(r.actionId, {
        ...action.verification,
        status: 'reproduced',
        evidence: path,
        verifiedAt: report.finishedAt,
        note: `Replayed by a fresh agent (conversation ${r.conversationId}). ${r.detail}`,
      });
    }
    log('info', 'replay.finished', { runId, ...report.totals, evidence: path });
    return { report, path };
  }

  private async replay(userId: string, runId: string, replayCase: ReplayCase, ctx: ReplayContext): Promise<ReplayResult> {
    const { actionId } = replayCase;
    const action = this.catalog.find(actionId);
    if (!action) return { actionId, outcome: 'skipped', detail: 'Not in the catalog. Run discovery first.' };
    if (!action.enabled) return { actionId, outcome: 'skipped', detail: `Disabled in the catalog: ${action.disabledReason ?? 'no reason given'}` };
    if (replayCase.skip) return { actionId, outcome: 'skipped', detail: replayCase.skip };
    const missing = (replayCase.needs ?? []).filter((key) => ctx[key] === undefined);
    if (missing.length) return { actionId, outcome: 'skipped', detail: `Needs ${missing.join(', ')} from an earlier case, which did not produce it.` };

    const prompt = fill(replayCase.prompt, ctx);
    const startedAt = Date.now();
    // A fresh agent: a brand-new conversation with no history, going through the app's chat.
    const { id: conversationId } = await this.chat.create(userId);
    const base = { actionId, prompt: redactString(fill(replayCase.prompt, forEvidence(ctx))), conversationId };
    let toolCalls: { actionId: string; status: string }[] = [];
    try {
      const { message } = await this.chat.send(userId, conversationId, prompt);
      toolCalls = (message.toolCalls ?? []).map((t) => ({ actionId: t.actionId, status: t.status }));
    } catch (err) {
      return { ...base, outcome: 'failed', detail: `The chat turn failed: ${(err as Error).message}`, durationMs: Date.now() - startedAt };
    }
    const done = { ...base, toolCalls, durationMs: Date.now() - startedAt };

    if (!toolCalls.some((t) => t.actionId === actionId && t.status === 'success')) {
      const called = toolCalls.map((t) => `${t.actionId}:${t.status}`).join(', ') || 'no tool';
      return { ...done, outcome: 'failed', detail: `The agent did not run ${actionId} successfully (called ${called}).` };
    }

    // The action's output, as recorded (redacted) in the audit trail of that conversation.
    const events = await this.audit.list(userId, conversationId, 50);
    const executed = events.find((e) => e.type === 'action.executed' && e.actionId === actionId && e.status === 'success');
    const output = executed?.payload.output ?? null;
    replayCase.capture?.(output, ctx);

    const verdict: ReplayVerdict = replayCase.verify
      ? await replayCase.verify(this.reader(userId, runId), ctx, output).catch((err: Error) => ({ ok: false, detail: `Check failed: ${err.message}` }))
      : { ok: true, detail: `${actionId} succeeded.` };
    return { ...done, outcome: verdict.ok ? 'reproduced' : 'failed', detail: verdict.detail };
  }

  /** Public reads for the independent checks: run by code, not by the model. */
  private reader(userId: string, runId: string): ReplayRead {
    return async (actionId, args) => {
      const result = await this.executeAction.execute(userId, actionId, args, { runId });
      return result.ok ? { ok: true, data: result.data } : { ok: false, data: null, message: result.message };
    };
  }
}
