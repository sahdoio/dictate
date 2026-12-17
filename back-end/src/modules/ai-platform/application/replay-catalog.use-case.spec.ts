import type { AuditTrail } from '#modules/audit/application/audit-trail.js';
import type { ExecuteActionUseCase } from '#modules/integrations/application/execute-action.use-case.js';
import type { CatalogAction } from '#modules/integrations/domain/catalog-action.entity.js';
import type { CatalogRepository } from '#modules/integrations/domain/catalog.repository.js';
import type { ConnectionRepository } from '#modules/integrations/domain/connection.repository.js';
import type { IntegrationRegistry } from '#modules/integrations/domain/integration-registry.js';
import type { ReplayCase } from '#modules/integrations/domain/replay-case.js';
import type { ChatUseCase } from './chat.use-case.js';
import type { ReplayReportStore } from './ports/replay-report-store.port.js';
import { ReplayCatalogUseCase, type ReplayReport } from './replay-catalog.use-case.js';

const action = (id: string, enabled = true): CatalogAction => ({
  id,
  product: 'brevo',
  name: id,
  description: id,
  category: 'Contacts',
  classification: 'public',
  auth: { type: 'api_key' },
  input: {},
  output: null,
  transport: { method: 'GET', baseUrl: 'https://api.example.com', path: `/${id}`, params: [] },
  sources: [{ kind: 'openapi', ref: id }],
  verification: { status: 'documented' },
  enabled,
  ...(enabled ? {} : { disabledReason: 'Outbound' }),
});

function setup(cases: ReplayCase[], agentCalls: Record<string, { actionId: string; status: 'success' | 'error' }[]>) {
  const actions = [action('create_list'), action('get_list'), action('send_now', false)];
  const updates: { id: string; status: string; evidence?: string }[] = [];
  const prompts: string[] = [];
  let conversation = 0;

  const catalog = {
    find: (id: string) => actions.find((a) => a.id === id),
    updateVerification: (id: string, v: CatalogAction['verification']) => updates.push({ id, status: v.status, evidence: v.evidence }),
  } as unknown as CatalogRepository;
  const chat = {
    create: async () => ({ id: `conv_${++conversation}` }),
    send: async (_u: string, _c: string, prompt: string) => {
      prompts.push(prompt);
      const key = Object.keys(agentCalls).find((k) => prompt.includes(k)) ?? '';
      return { message: { role: 'assistant', content: 'done', createdAt: '', toolCalls: (agentCalls[key] ?? []).map((t) => ({ ...t, input: {}, summary: '' })) } };
    },
  } as unknown as ChatUseCase;
  const audit = {
    list: async (_u: string, conversationId: string) => [
      { type: 'action.executed', actionId: 'create_list', status: 'success', conversationId, payload: { output: { id: 42 } } },
    ],
  } as unknown as AuditTrail;
  const execute = {
    execute: async (_u: string, id: string, args: Record<string, unknown>) =>
      id === 'get_list' && args.listId === 42 ? { ok: true, actionId: id, status: 200, data: { name: 'replay-list' } } : { ok: false, actionId: id, code: 'not_found', message: 'nope' },
  } as unknown as ExecuteActionUseCase;
  const reports = { save: (r: ReplayReport) => `evidence/replay/${r.runId}/summary.md` } as unknown as ReplayReportStore;
  const connections = { find: () => ({ integrationId: 'brevo' }) } as unknown as ConnectionRepository;
  const registry = { get: () => ({ id: 'brevo', replayCases: cases }) } as unknown as IntegrationRegistry;

  const useCase = new ReplayCatalogUseCase(chat, execute, catalog, connections, registry, audit, reports);
  return { useCase, updates, prompts };
}

describe('ReplayCatalogUseCase', () => {
  const cases: ReplayCase[] = [
    {
      actionId: 'create_list',
      prompt: 'Create the list {tag}-list',
      capture: (output, ctx) => {
        ctx.listId = (output as { id: number }).id;
      },
      verify: async (read, ctx) => {
        const res = await read('get_list', { listId: ctx.listId });
        return { ok: res.ok, detail: res.ok ? 'found' : 'missing' };
      },
    },
    { actionId: 'get_list', prompt: 'Show list #{listId}', needs: ['listId'] },
    { actionId: 'send_now', prompt: 'Send it' },
    { actionId: 'missing_action', prompt: 'Anything' },
  ];

  it('marks an action reproduced only when the fresh agent ran it and the check agrees', async () => {
    const { useCase, updates, prompts } = setup(cases, {
      'Create the list': [{ actionId: 'create_list', status: 'success' }],
      'Show list #42': [{ actionId: 'get_list', status: 'error' }],
    });
    const { report, path } = await useCase.run('user-1', { model: 'test-model' });

    const outcome = Object.fromEntries(report.results.map((r) => [r.actionId, r.outcome]));
    expect(outcome).toEqual({ create_list: 'reproduced', get_list: 'failed', send_now: 'skipped', missing_action: 'skipped' });
    // The captured ID from the first case fills the second prompt, sent to a new conversation.
    expect(prompts[1]).toBe('Show list #42');
    expect(new Set(report.results.map((r) => r.conversationId).filter(Boolean)).size).toBe(2);
    expect(updates).toEqual([{ id: 'create_list', status: 'reproduced', evidence: path }]);
    expect(report.totals).toEqual({ cases: 4, reproduced: 1, failed: 1, skipped: 2 });
  });

  it('skips a case whose input an earlier case did not produce', async () => {
    const { useCase, updates } = setup(cases, { 'Create the list': [{ actionId: 'get_list', status: 'success' }] });
    const { report } = await useCase.run('user-1', { model: 'test-model', only: ['create_list', 'get_list'] });

    expect(report.results.map((r) => [r.actionId, r.outcome])).toEqual([
      ['create_list', 'failed'],
      ['get_list', 'skipped'],
    ]);
    expect(updates).toEqual([]);
  });
});
