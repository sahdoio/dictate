import { redact, redactString } from './redact.js';

describe('audit redaction', () => {
  it('removes values under secret-looking keys, at any depth', () => {
    const out = redact({ apiKey: 'abc', nested: { Authorization: 'Bearer x', 'api-key': 'y', name: 'ok' } });
    expect(out).toEqual({ apiKey: '[REDACTED]', nested: { Authorization: '[REDACTED]', 'api-key': '[REDACTED]', name: 'ok' } });
  });

  it('removes secrets embedded in strings', () => {
    expect(redactString('key xkeysib-123abc-XYZ rejected')).toBe('key [REDACTED] rejected');
    expect(redactString('token sk-proj-abcdefghijklmnop')).toBe('token [REDACTED]');
  });

  it('masks email addresses', () => {
    expect(redact({ email: 'eduardo@example.com', note: 'sent to ana.maria@brevo.com' })).toEqual({
      email: 'e***@example.com',
      note: 'sent to a***@brevo.com',
    });
  });

  it('cuts long strings and long arrays', () => {
    const out = redact({ text: 'x'.repeat(600), list: Array.from({ length: 25 }, (_, i) => i) });
    expect((out.text as string).endsWith('…[+100 chars]')).toBe(true);
    expect((out.list as unknown[]).length).toBe(21);
  });

  it('replaces oversized payloads with a summary', () => {
    const out = redact({ rows: Array.from({ length: 20 }, () => 'y'.repeat(499)), other: Array.from({ length: 20 }, () => 'z'.repeat(499)) });
    expect(out).toMatchObject({ truncated: true, keys: ['rows', 'other'] });
  });
});
