import { Injectable } from '@nestjs/common';
import { createAgent } from 'langchain';
import { createChatModel } from '#shared/infra/llm/chat-model.factory.js';
import { AgentRunner, type AgentRunInput } from '#modules/ai-platform/application/ports/agent-runner.port.js';
import { buildCatalogTools } from './catalog-tools.js';
import { OtelCallbackHandler } from './otel-callback-handler.js';

/** AgentRunner backed by a LangChain.js agent with native tool calling. */
@Injectable()
export class LangChainAgentRunner extends AgentRunner {
  async run({ systemPrompt, history, actions, execute, onToolCall, limits }: AgentRunInput): Promise<string> {
    const tools = buildCatalogTools(actions, execute, onToolCall, limits.maxToolCalls);
    const agent = createAgent({ model: createChatModel(), tools, systemPrompt });
    const result = await agent.invoke(
      { messages: history },
      { recursionLimit: limits.maxToolCalls * 2 + 4, signal: AbortSignal.timeout(limits.timeoutMs), callbacks: [new OtelCallbackHandler()] },
    );
    const last = result.messages.at(-1);
    return typeof last?.content === 'string' ? last.content : JSON.stringify(last?.content ?? '');
  }
}
