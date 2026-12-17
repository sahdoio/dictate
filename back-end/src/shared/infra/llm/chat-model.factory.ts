import { ChatOpenAI } from '@langchain/openai';
import { env } from '#config/env';
import { LlmNotConfiguredError } from '#shared/domain/errors';

export { LlmNotConfiguredError };

/** Server-side model factory. The provider and model come from env, never from the client. */
export function createChatModel(opts: { temperature?: number; maxTokens?: number } = {}): ChatOpenAI {
  const e = env();
  if (e.LLM_PROVIDER === 'openai') {
    if (!e.OPENAI_API_KEY) throw new LlmNotConfiguredError();
    return new ChatOpenAI({
      model: e.LLM_MODEL,
      apiKey: e.OPENAI_API_KEY,
      temperature: opts.temperature ?? 0,
      maxTokens: opts.maxTokens ?? e.AGENT_MAX_OUTPUT_TOKENS,
      timeout: e.AGENT_TIMEOUT_MS,
    });
  }
  throw new LlmNotConfiguredError();
}
