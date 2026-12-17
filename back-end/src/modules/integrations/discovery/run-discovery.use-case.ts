import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '../../../common/ids.js';
import { JsonStore } from '../../../common/json-store.js';
import { log } from '../../../common/logger.js';
import type { CatalogAction } from '../catalog/catalog.schema.js';
import { CatalogRepository } from '../catalog/catalog.repository.js';
import { ConnectionRepository } from '../connection/connection.repository.js';
import { IntegrationRegistry } from '../integration-registry.service.js';
import { enrichOperations, type Enrichment } from './action-enricher.js';
import { extractOperations, fetchOpenApi, stableActionId, type ExtractedOperation } from './openapi.js';

type StepStatus = 'pending' | 'running' | 'done' | 'failed';
type Step = { key: string; label: string; status: StepStatus; detail?: string };

export type DiscoveryRun = {
  id: string;
  userId: string;
  integrationId: string;
  status: 'running' | 'succeeded' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  steps: Step[];
  summary: { total: number; public: number; private: number; enabled: number } | null;
  error: string | null;
};

const STEPS: [string, string][] = [
  ['fetch_sources', 'Fetch documentation sources'],
  ['extract_operations', 'Extract documented operations'],
  ['enrich_actions', 'Describe business actions with the LLM'],
  ['merge_private_actions', 'Merge private actions from captured evidence'],
  ['publish_catalog', 'Validate and publish the catalog'],
];

const OUTBOUND = /(send|export|report)/i;

@Injectable()
export class RunDiscoveryUseCase {
  private readonly runs = new JsonStore<DiscoveryRun[]>('discovery-runs.json');

  constructor(
    private readonly registry: IntegrationRegistry,
    private readonly connections: ConnectionRepository,
    private readonly catalog: CatalogRepository,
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
    const run = (this.runs.read() ?? []).find((r) => r.id === id && r.userId === userId);
    if (!run) throw new NotFoundException('Discovery run not found.');
    return run;
  }

  latest(userId: string): DiscoveryRun {
    const run = (this.runs.read() ?? []).filter((r) => r.userId === userId).at(-1);
    if (!run) throw new NotFoundException('No discovery run yet.');
    return run;
  }

  private save(run: DiscoveryRun) {
    const all = (this.runs.read() ?? []).filter((r) => r.id !== run.id);
    this.runs.write([...all, run].slice(-20));
  }

  private async step<T>(run: DiscoveryRun, key: string, fn: () => Promise<{ value: T; detail: string }>): Promise<T> {
    const s = run.steps.find((x) => x.key === key)!;
    s.status = 'running';
    this.save(run);
    try {
      const { value, detail } = await fn();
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

  private async execute(run: DiscoveryRun) {
    const integration = this.registry.get(run.integrationId);
    log('info', 'discovery.started', { runId: run.id, integrationId: integration.id });
    try {
      const docs = await this.step(run, 'fetch_sources', async () => {
        const fetched = await Promise.all(integration.discovery.openapi.map(async (src) => ({ src, doc: await fetchOpenApi(src.url) })));
        return { value: fetched, detail: `${fetched.length} OpenAPI documents` };
      });

      const ops = await this.step(run, 'extract_operations', async () => {
        const all = docs.flatMap(({ src, doc }) => extractOperations(doc, src));
        return { value: all, detail: `${all.length} operations in scope` };
      });

      const enrichment = await this.step(run, 'enrich_actions', async () => {
        const r = await enrichOperations(ops);
        return { value: r, detail: r.usedLlm ? `${r.byId.size} actions described` : (r.note ?? 'Fallback used') };
      });

      const blocked = integration.discovery.blockedOperations ?? {};
      const publicActions = ops.map((op) => {
        const action = this.toAction(integration.id, op, enrichment.byId.get(op.operationId));
        const reason = blocked[op.operationId];
        return reason ? { ...action, enabled: false, disabledReason: reason } : action;
      });

      const merged = await this.step(run, 'merge_private_actions', async () => {
        const previous = this.catalog.get(integration.id);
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
  }

  private toAction(product: string, op: ExtractedOperation, enrichment: Enrichment | undefined): CatalogAction {
    const destructive = op.method === 'DELETE' || enrichment?.effect === 'destructive' || /remove|delete/i.test(op.operationId);
    const outbound = enrichment?.effect === 'outbound' || OUTBOUND.test(op.operationId.split('_').slice(1).join('_'));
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
