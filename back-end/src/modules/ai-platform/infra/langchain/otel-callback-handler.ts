import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import type { Serialized } from '@langchain/core/load/serializable';
import type { BaseMessage } from '@langchain/core/messages';
import type { LLMResult } from '@langchain/core/outputs';
import { context, SpanKind, SpanStatusCode, type Context, type Span } from '@opentelemetry/api';
import { tracer } from '../../../../shared/infra/telemetry/spans.js';

type Usage = { input_tokens?: number; output_tokens?: number };

/**
 * One span per model call, following the OpenTelemetry GenAI semantic conventions (gen_ai.*).
 * Records model, latency and token usage; never the prompt or the completion text.
 */
export class OtelCallbackHandler extends BaseCallbackHandler {
  name = 'otel';
  private readonly spans = new Map<string, Span>();

  /** parent: the context of the chat turn, so model spans nest under it. */
  constructor(private readonly parent: Context = context.active()) {
    super();
  }

  override handleChatModelStart(
    _llm: Serialized,
    _messages: BaseMessage[][],
    runId: string,
    _parentRunId?: string,
    extraParams?: Record<string, unknown>,
    _tags?: string[],
    metadata?: Record<string, unknown>,
  ) {
    const params = (extraParams?.invocation_params ?? {}) as { model?: string; max_tokens?: number; temperature?: number };
    const model = (metadata?.ls_model_name as string | undefined) ?? params.model ?? 'unknown';
    const provider = (metadata?.ls_provider as string | undefined) ?? 'openai';
    const span = tracer.startSpan(
      `chat ${model}`,
      {
        kind: SpanKind.CLIENT,
        attributes: {
          'gen_ai.operation.name': 'chat',
          'gen_ai.system': provider,
          'gen_ai.request.model': model,
          ...(params.max_tokens ? { 'gen_ai.request.max_tokens': params.max_tokens } : {}),
          ...(params.temperature !== undefined ? { 'gen_ai.request.temperature': params.temperature } : {}),
        },
      },
      this.parent,
    );
    this.spans.set(runId, span);
  }

  override handleLLMEnd(output: LLMResult, runId: string) {
    const span = this.spans.get(runId);
    if (!span) return;
    const generation = output.generations?.[0]?.[0] as { message?: { usage_metadata?: Usage; tool_calls?: unknown[]; response_metadata?: { model_name?: string; finish_reason?: string } } } | undefined;
    const usage = generation?.message?.usage_metadata;
    const tokenUsage = output.llmOutput?.tokenUsage as { promptTokens?: number; completionTokens?: number } | undefined;
    const input = usage?.input_tokens ?? tokenUsage?.promptTokens;
    const outputTokens = usage?.output_tokens ?? tokenUsage?.completionTokens;
    if (input !== undefined) span.setAttribute('gen_ai.usage.input_tokens', input);
    if (outputTokens !== undefined) span.setAttribute('gen_ai.usage.output_tokens', outputTokens);
    const meta = generation?.message?.response_metadata;
    if (meta?.model_name) span.setAttribute('gen_ai.response.model', meta.model_name);
    if (meta?.finish_reason) span.setAttribute('gen_ai.response.finish_reasons', [meta.finish_reason]);
    span.setAttribute('dictate.llm.tool_calls_requested', generation?.message?.tool_calls?.length ?? 0);
    span.end();
    this.spans.delete(runId);
  }

  override handleLLMError(err: Error, runId: string) {
    const span = this.spans.get(runId);
    if (!span) return;
    span.recordException(err);
    span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
    span.end();
    this.spans.delete(runId);
  }
}
