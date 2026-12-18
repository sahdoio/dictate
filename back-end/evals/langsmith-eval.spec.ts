import { describe, expect, it } from 'vitest';
import type { Turn } from './eval-case.js';
import { failingCases } from './evaluators.js';
import { scrub } from './langsmith-client.js';
import { allowed, blindRetries, toTrajectory } from './trajectory.js';

const turn = (calls: { actionId: string; status: 'success' | 'error'; input?: Record<string, unknown> }[]): Turn => ({
  user: 'Add eduardo@example.com to the VIP list',
  reply: { role: 'assistant', content: 'Done', createdAt: '', toolCalls: calls.map((c) => ({ ...c, input: c.input ?? {}, summary: c.actionId })) },
  requests: [],
});

describe('trajectory', () => {
  it('turns tool calls into OpenAI-style messages and budgets into repeated reference calls', () => {
    const messages = toTrajectory([turn([{ actionId: 'get_lists', status: 'success' }])]);
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant']);
    const names = allowed({ required: [], allowed: { get_lists: 2, create_contact: 1 } })[0];
    expect(names.role === 'assistant' && names.tool_calls?.map((t) => t.function.name)).toEqual(['get_lists', 'get_lists', 'create_contact']);
  });

  it('flags a call repeated with the same arguments after it failed, not a corrected one', () => {
    const failedTwice = turn([
      { actionId: 'create_contact', status: 'error', input: { email: 'a@example.com' } },
      { actionId: 'create_contact', status: 'error', input: { email: 'a@example.com' } },
    ]);
    const corrected = turn([
      { actionId: 'create_contact', status: 'error', input: { email: 'a@example.com', listIds: [9] } },
      { actionId: 'create_contact', status: 'success', input: { email: 'a@example.com' } },
    ]);
    expect(blindRetries([failedTwice])).toEqual(['create_contact']);
    expect(blindRetries([corrected])).toEqual([]);
  });
});

describe('pass-rate gate', () => {
  it('fails a case below the minimum rate and names its first failure', () => {
    const verdicts = new Map([
      ['stable', [{ pass: true }, { pass: true }, { pass: false, comment: 'x' }]],
      ['flaky', [{ pass: true }, { pass: false, comment: 'wrote before asking' }, { pass: false }]],
    ]);
    const failing = failingCases(verdicts, 0.66);
    expect(failing).toHaveLength(1);
    expect(failing[0]).toContain('flaky: 1/3 runs passed');
    expect(failing[0]).toContain('wrote before asking');
  });
});

describe('scrubbing before upload', () => {
  it('masks credentials, cookies and real addresses, and keeps synthetic ones', () => {
    const out = scrub({
      key: 'xkeysib-0123456789abcdef-XyZ',
      openai: 'sk-proj-abcdefghijklmnopqrstuvwxyz0123456789',
      header: 'Cookie: session=abc123; other=1',
      real: 'contact owner@gmail.com',
      synthetic: 'eduardo@example.com and hello@acme-shoes.test',
    });
    const text = JSON.stringify(out);
    expect(text).not.toMatch(/xkeysib-|sk-proj-abcdef|session=abc123|owner@gmail\.com/);
    expect(text).toContain('eduardo@example.com');
    expect(text).toContain('hello@acme-shoes.test');
  });
});
