import { describe, expect, it } from 'vitest';
import type { Turn } from '../types.js';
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
