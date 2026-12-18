import { trace } from '@opentelemetry/api';
import { describe, expect, it } from 'vitest';
import { takeUsage } from './usage.js';

describe('usage', () => {
  it('sums the agents\' model spans into tokens and cost', () => {
    takeUsage();
    const span = trace.getTracer('test').startSpan('chat gpt-4.1-mini', {
      attributes: { 'gen_ai.operation.name': 'chat', 'gen_ai.request.model': 'gpt-4.1-mini', 'gen_ai.usage.input_tokens': 1_000_000, 'gen_ai.usage.output_tokens': 500_000 },
    });
    span.end();
    trace.getTracer('test').startSpan('not a model call').end();
    expect(takeUsage()).toEqual({ modelCalls: 1, inputTokens: 1_000_000, outputTokens: 500_000, costUsd: 1.2 });
    expect(takeUsage()).toEqual({ modelCalls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 });
  });
});
