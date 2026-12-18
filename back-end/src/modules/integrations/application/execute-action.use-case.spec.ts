import { describe, expect, it } from 'vitest';
import { describeFailure } from './execute-action.use-case.js';

describe('describeFailure', () => {
  it('explains a refused dashboard session instead of asking for a new one', () => {
    const [code, message] = describeFailure('session', 403);
    expect(code).toBe('session_blocked');
    expect(message).toContain('cannot run from Dictate');
    expect(message).toContain('Pasting a new login does not change this');
  });

  it('asks for a new login when the session expired', () => {
    const [code, message] = describeFailure('session', 401);
    expect(code).toBe('invalid_credential');
    expect(message).toContain('Connect → Private actions access');
  });

  it('keeps the generic mapping for public actions', () => {
    expect(describeFailure('api_key', 403)[0]).toBe('invalid_credential');
    expect(describeFailure('api_key', 500)[0]).toBe('upstream_error');
  });
});
