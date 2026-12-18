import { describe, expect, it } from 'vitest';
import { toAgentHistory } from './agent-history.js';

describe('toAgentHistory', () => {
  it('appends the draft card to its message so a later turn saves the exact texts', () => {
    const history = toAgentHistory([
      { role: 'user', content: 'Sneakers, 20% off until Sunday', createdAt: '' },
      {
        role: 'assistant',
        content: 'The draft is ready.',
        createdAt: '',
        toolCalls: [
          {
            actionId: 'present_campaign_draft',
            kind: 'business',
            status: 'success',
            input: {},
            summary: '',
            artifact: {
              type: 'campaign_draft',
              issues: [],
              draft: { name: 'Sneakers', subject: 'Ends Dec 20', previewText: 'p', body: 'b', ctaText: 'Shop', ctaUrl: 'https://x.test', senderName: 'Shop', senderEmail: 'hi@x.test' },
            },
          },
        ],
      },
    ]);
    expect(history[0].content).toBe('Sneakers, 20% off until Sunday');
    expect(history[1].content).toContain('The draft is ready.\n\n[Campaign draft shown to the user]');
    expect(history[1].content).toContain('Subject: Ends Dec 20');
    expect(history[1].content).toContain('From: Shop <hi@x.test>');
    expect(history[1].content).toContain('Call to action: Shop → https://x.test');
  });
});
