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

describe('log', () => {
  it('attaches the request id and redacts fields', async () => {
    const { log, rootLogger } = await import('./logger.js');
    const { requestContext } = await import('./request-context.js');
    const spy = vi.spyOn(rootLogger, 'info').mockImplementation(() => undefined);
    requestContext.run({ requestId: 'req-12345678' }, () => log('info', 'test.event', { apiKey: 'xkeysib-1', listId: 3 }));
    expect(spy).toHaveBeenCalledWith({ event: 'test.event', requestId: 'req-12345678', apiKey: '[redacted]', listId: 3 }, 'test.event');
    spy.mockRestore();
  });
});
