import { ChatOpenAI } from '@langchain/openai';
import { env } from '../config/env.js';

export class LlmNotConfiguredError extends Error {
  constructor() {
    super('No LLM is configured. Set OPENAI_API_KEY (and optionally LLM_MODEL) in back-end/.env.');
  }
}

/** Server-side model factory. The provider and model come from env, never from the client. */
export function createChatModel(opts: { temperature?: number; maxTokens?: number } = {}) {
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
