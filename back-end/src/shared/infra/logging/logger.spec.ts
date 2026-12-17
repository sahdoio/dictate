import { redact } from './logger.js';

describe('redact', () => {
  it('removes credentials and personal data', () => {
    const out = redact({
      headers: { 'api-key': 'xkeysib-abc', Cookie: 'sid=1' },
      note: 'key xkeysib-123 for eduardo@example.com',
      email: 'eduardo@example.com',
      listId: 7,
    }) as Record<string, unknown>;
    expect(JSON.stringify(out)).not.toMatch(/xkeysib-|example\.com|sid=1/);
    expect(out.listId).toBe(7);
  });
});
