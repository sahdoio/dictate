import { describe, expect, it } from 'vitest';
import { scrub } from './client.js';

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
