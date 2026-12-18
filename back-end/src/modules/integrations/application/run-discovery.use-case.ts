import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '#shared/domain/ids';
import { AuditTrail } from '#modules/audit/application/audit-trail';
import { log } from '#shared/infra/logging/logger';
import { withSpan } from '#shared/infra/telemetry/spans';
import type { CatalogAction } from '#modules/integrations/domain/catalog-action.entity';
import { CatalogRepository } from '#modules/integrations/domain/catalog.repository';
import { ConnectionRepository } from '#modules/integrations/domain/connection.repository';
import { DiscoveryRunRepository } from '#modules/integrations/domain/discovery-run.repository';
import { type DiscoveryRun } from '#modules/integrations/domain/discovery-run.entity';
import { IntegrationRegistry } from '#modules/integrations/domain/integration-registry';
import { extractOperations, stableActionId, type ExtractedOperation } from './openapi-parser.js';
import { ActionEnricher, type Enrichment } from './ports/action-enricher.port.js';
import { ApiSpecFetcher } from './ports/api-spec-fetcher.port.js';

const STEPS: [string, string][] = [
  ['fetch_sources', 'Fetch documentation sources'],
  ['extract_operations', 'Extract documented operations'],
  ['enrich_actions', 'Describe business actions with the LLM'],
  ['merge_private_actions', 'Merge private actions from captured evidence'],
  ['publish_catalog', 'Validate and publish the catalog'],
];

const OUTBOUND_WORDS = new Set(['send', 'export', 'report']);
const DESTRUCTIVE_WORDS = new Set(['remove', 'delete']);
/** Left in a published schema when it points to a definition the document does not contain. */
const UNRESOLVED_SCHEMA = /"Reference to [A-Za-z0-9_]+"/;

@Injectable()
export class RunDiscoveryUseCase {
  constructor(
    private readonly registry: IntegrationRegistry,
    private readonly connections: ConnectionRepository,
    private readonly catalog: CatalogRepository,
    private readonly runs: DiscoveryRunRepository,
    private readonly specs: ApiSpecFetcher,
    private readonly enricher: ActionEnricher,
    private readonly audit: AuditTrail,
  ) {}

  start(userId: string): DiscoveryRun {
    const connection = this.connections.find(userId);
    if (!connection) throw new BadRequestException('Connect a product before running discovery.');
    const run: DiscoveryRun = {
      id: newId('run'),
      userId,
      integrationId: connection.integrationId,
      status: 'running',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      steps: STEPS.map(([key, label]) => ({ key, label, status: 'pending' })),
      summary: null,
      error: null,
    };
    this.save(run);
    void this.execute(run);
    return run;
  }

  get(userId: string, id: string): DiscoveryRun {
    const run = this.runs.findById(userId, id);
    if (!run) throw new NotFoundException('Discovery run not found.');
    return run;
  }

  latest(userId: string): DiscoveryRun {
    const run = this.runs.findLatest(userId);
    if (!run) throw new NotFoundException('No discovery run yet.');
    return run;
  }

  private save(run: DiscoveryRun) {
    this.runs.save(run);
  }

  private async step<T>(run: DiscoveryRun, key: string, fn: () => Promise<{ value: T; detail: string }>): Promise<T> {
    const s = run.steps.find((x) => x.key === key)!;
    s.status = 'running';
    this.save(run);
    try {
      const { value, detail } = await withSpan(`discovery.${key}`, { 'dictate.discovery.step': key }, async (span) => {
        const result = await fn();
        span.setAttribute('dictate.discovery.detail', result.detail);
        return result;
      });
      s.status = 'done';
      s.detail = detail;
      this.save(run);
      return value;
    } catch (err) {
      s.status = 'failed';
      s.detail = (err as Error).message;
      this.save(run);
      throw err;
    }
  }

  private execute(run: DiscoveryRun) {
    return withSpan('discovery.run', { 'dictate.discovery.run_id': run.id, 'dictate.integration': run.integrationId }, async (span) => {
      await this.executeSteps(run);
      span.setAttribute('dictate.discovery.status', run.status);
      if (run.summary) span.setAttributes({ 'dictate.catalog.actions': run.summary.total, 'dictate.catalog.enabled': run.summary.enabled });
    });
  }

  private async executeSteps(run: DiscoveryRun) {
    const integration = this.registry.get(run.integrationId);
    log('info', 'discovery.started', { runId: run.id, integrationId: integration.id });
    try {
      const docs = await this.step(run, 'fetch_sources', async () => {
        const fetched = await Promise.all(integration.discovery.openapi.map(async (src) => ({ src, doc: await this.specs.fetch(src.url) })));
        return { value: fetched, detail: `${fetched.length} OpenAPI documents` };
      });

      const ops = await this.step(run, 'extract_operations', async () => {
        const all = docs.flatMap(({ src, doc }) => extractOperations(doc, src));
        return { value: all, detail: `${all.length} operations in scope` };
      });

      const enrichment = await this.step(run, 'enrich_actions', async () => {
        const r = await this.enricher.enrich(ops);
        return { value: r, detail: r.usedLlm ? `${r.byId.size} actions described` : (r.note ?? 'Fallback used') };
      });

      const blocked = integration.discovery.blockedOperations ?? {};
      const previous = this.catalog.get(integration.id);
      const publicActions = ops.map((op) => {
        const override = integration.discovery.inputOverrides?.[op.operationId];
        const base = this.toAction(integration.id, op, enrichment.byId.get(op.operationId));
        const action: CatalogAction = override
          ? {
              ...base,
              input: override.input,
              transport: { ...base.transport, params: override.params },
              sources: [...base.sources, { kind: 'docs', ref: override.source }],
            }
          : base;
        const reason = blocked[op.operationId];
        if (reason) return { ...action, enabled: false, disabledReason: reason };
        // Accuracy over volume: an input the agent cannot read is not offered as a tool.
        if (action.enabled && UNRESOLVED_SCHEMA.test(JSON.stringify(action.input))) {
          return { ...action, enabled: false, disabledReason: 'The published input schema is incomplete (it points to definitions missing from the document).' };
        }
        // Keep a fresh-agent replay across re-runs while the endpoint is unchanged: its evidence still holds.
        const prior = previous.actions.find((a) => a.id === action.id);
        const sameEndpoint = prior?.transport.method === action.transport.method && prior?.transport.path === action.transport.path;
        return prior?.verification.status === 'reproduced' && sameEndpoint ? { ...action, verification: prior.verification } : action;
      });

      const merged = await this.step(run, 'merge_private_actions', async () => {
        const privates = integration.privateActions.map((p) => {
          const prior = previous.actions.find((a) => a.id === p.action.id);
          // Keep a reproduced verification across re-runs: the evidence is still valid.
          return prior?.verification.status === 'reproduced' ? { ...p.action, verification: prior.verification } : p.action;
        });
        return { value: [...publicActions, ...privates], detail: `${privates.length} private action(s)` };
      });

      const published = await this.step(run, 'publish_catalog', async () => {
        const c = this.catalog.publish({ product: integration.id, generatedAt: new Date().toISOString(), actions: merged });
        return { value: c, detail: `${c.actions.length} actions published` };
      });

      run.summary = {
        total: published.actions.length,
        public: published.actions.filter((a) => a.classification !== 'private').length,
        private: published.actions.filter((a) => a.classification !== 'public').length,
        enabled: published.actions.filter((a) => a.enabled).length,
      };
      run.status = 'succeeded';
    } catch (err) {
      run.status = 'failed';
      run.error = (err as Error).message;
      log('error', 'discovery.failed', { runId: run.id, error: run.error });
    }
    run.finishedAt = new Date().toISOString();
    this.save(run);
    log('info', 'discovery.finished', { runId: run.id, status: run.status });
    await this.audit.record({
      userId: run.userId,
      type: 'discovery.finished',
      status: run.status === 'succeeded' ? 'success' : 'error',
      runId: run.id,
      durationMs: Date.parse(run.finishedAt) - Date.parse(run.startedAt),
      payload: { integrationId: run.integrationId, summary: run.summary },
      error: run.error ?? undefined,
    });
  }

  private toAction(product: string, op: ExtractedOperation, enrichment: Enrichment | undefined): CatalogAction {
    const { destructive, outbound } = classifyEffect(op, enrichment?.effect);
    const enabled = !destructive && !outbound;
    return {
      id: stableActionId(op.operationId),
      product,
      name: enrichment?.name ?? op.summary ?? op.operationId,
      description: enrichment?.description ?? op.summary ?? op.operationId,
      category: enrichment?.category ?? op.tag,
      classification: 'public',
      auth: { type: 'api_key' },
      input: op.input,
      output: op.output,
      transport: { method: op.method, baseUrl: op.baseUrl, path: op.path, params: op.params },
      sources: [{ kind: 'openapi', ref: `${op.sourceUrl}#${op.operationId}` }],
      verification: { status: 'documented' },
      enabled,
      ...(enabled ? {} : { disabledReason: destructive ? 'Destructive actions are not exposed in the MVP.' : 'Outbound actions (send/export) are not exposed in the MVP.' }),
    };
  }
}

/** The words of an operation id: "senders_getSenders" → ["senders", "get", "senders"]. */
function wordsOf(operationId: string): string[] {
  return operationId
    .split(/_|(?=[A-Z])/)
    .map((w) => w.toLowerCase())
    .filter(Boolean);
}

/**
 * Whether an operation deletes data or sends something out, from its method, the LLM's reading and
 * whole words of its id. Whole words, because "getSenders" contains "send" but sends nothing. A GET
 * only reads, so it is never outbound.
 */
export function classifyEffect(
  op: Pick<ExtractedOperation, 'method' | 'operationId'>,
  effect: 'read' | 'write' | 'destructive' | 'outbound' | undefined,
): { destructive: boolean; outbound: boolean } {
  const words = wordsOf(op.operationId);
  const destructive = op.method === 'DELETE' || effect === 'destructive' || words.some((w) => DESTRUCTIVE_WORDS.has(w));
  const outbound = op.method !== 'GET' && (effect === 'outbound' || words.some((w) => OUTBOUND_WORDS.has(w)));
  return { destructive, outbound };
}
