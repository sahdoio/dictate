import { trace } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';

/**
 * Token usage of the agents, read from the same OpenTelemetry spans the API sends to Jaeger
 * (`gen_ai.usage.*`, written by OtelCallbackHandler). The evals register an in-memory provider,
 * so a run is measured on exactly the production path. Judge calls are not included.
 */
const exporter = new InMemorySpanExporter();
trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }));

/** USD per million tokens, from the providers' public price lists. Override in .env for other prices. */
const PRICES: Record<string, { input: number; output: number }> = {
  'gpt-4.1': { input: 2, output: 8 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6 },
  'gpt-4.1-nano': { input: 0.1, output: 0.4 },
  'gpt-4o': { input: 2.5, output: 10 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
};

export type Usage = { modelCalls: number; inputTokens: number; outputTokens: number; costUsd?: number };

function price(model: string): { input: number; output: number } | undefined {
  const input = Number(process.env.EVAL_PRICE_INPUT_PER_M);
  const output = Number(process.env.EVAL_PRICE_OUTPUT_PER_M);
  if (input > 0 && output > 0) return { input, output };
  return PRICES[model];
}

/** The usage since the last call. Unknown models get tokens but no cost. */
export function takeUsage(): Usage {
  const spans = exporter.getFinishedSpans().filter((s) => s.attributes['gen_ai.operation.name'] === 'chat');
  exporter.reset();
  let costUsd: number | undefined = 0;
  const usage: Usage = { modelCalls: spans.length, inputTokens: 0, outputTokens: 0 };
  for (const s of spans) {
    const input = Number(s.attributes['gen_ai.usage.input_tokens'] ?? 0);
    const output = Number(s.attributes['gen_ai.usage.output_tokens'] ?? 0);
    usage.inputTokens += input;
    usage.outputTokens += output;
    const model = s.attributes['gen_ai.request.model'];
    const p = typeof model === 'string' ? price(model) : undefined;
    costUsd = p && costUsd !== undefined ? costUsd + (input * p.input + output * p.output) / 1_000_000 : undefined;
  }
  return { ...usage, ...(costUsd !== undefined ? { costUsd: Math.round(costUsd * 1e6) / 1e6 } : {}) };
}
