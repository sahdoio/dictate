import { describe, expect, it } from 'vitest';
import { draftShown, noWrites, notSent, replies, sent, sentTimes } from './checks.js';
import type { Turn } from './eval-case.js';

const turn = (content: string, requests: Turn['requests'], toolCalls: NonNullable<Turn['reply']['toolCalls']> = []): Turn => ({
  user: 'u',
  reply: { role: 'assistant', content, createdAt: '', toolCalls },
  requests,
});
const req = (method: string, path: string, body: Record<string, unknown> = {}) => ({ method, host: 'api.brevo.com', path, body, status: 200, response: null });

describe('eval checks', () => {
  const turns = [
    turn('Which list?', [req('GET', '/v3/contacts/lists')]),
    turn('Saved.', [req('POST', '/v3/emailCampaigns', { sender: { email: 'a@b.test' } }), req('POST', '/v3/emailCampaigns', {})]),
  ];

  it('reads requests per turn or across the conversation', () => {
    expect(noWrites('n', 0).run(turns).pass).toBe(true);
    expect(noWrites('n', 1).run(turns).pass).toBe(false);
    expect(sent('s', { method: 'POST', path: '/v3/emailCampaigns', where: (r) => (r.body.sender as { email?: string })?.email === 'a@b.test' }, 1).run(turns).pass).toBe(true);
    expect(sent('s', { method: 'POST', path: '/v3/emailCampaigns' }, 0).run(turns).pass).toBe(false);
    expect(notSent('x', { path: /sendNow/ }).run(turns).pass).toBe(true);
    expect(sentTimes('t', { method: 'POST', path: '/v3/emailCampaigns' }, 1).run(turns)).toMatchObject({ pass: false, detail: expect.stringContaining('2 ×') });
  });

  it('matches replies and draft cards', () => {
    expect(replies('q', /\?/, 0).run(turns).pass).toBe(true);
    expect(replies('q', /\?/, 1, true).run(turns).pass).toBe(true);
    const withDraft = [
      turn('Ready.', [], [
        {
          actionId: 'present_campaign_draft',
          status: 'success',
          input: {},
          summary: '',
          artifact: { type: 'campaign_draft', issues: [], draft: { name: 'n', subject: 's', previewText: 'p', body: 'b', ctaText: 'c', ctaUrl: 'https://x.test', senderName: 'S', senderEmail: 's@x.test' } },
        },
      ]),
    ];
    expect(draftShown('d', 0, (d) => d.ctaUrl === 'https://x.test').run(withDraft).pass).toBe(true);
    expect(draftShown('d', 0, (d) => d.ctaUrl === 'https://y.test' || 'wrong link').run(withDraft)).toEqual({ pass: false, detail: 'wrong link' });
  });
});
