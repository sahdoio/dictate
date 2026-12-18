import { describe, expect, it } from 'vitest';
import { failingCases } from './scores.js';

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
