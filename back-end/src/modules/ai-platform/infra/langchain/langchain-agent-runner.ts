import { Injectable } from '@nestjs/common';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { context } from '@opentelemetry/api';
import { createAgent, tool } from 'langchain';
import { z } from 'zod';
import { createChatModel } from '#shared/infra/llm/chat-model.factory';
import { log } from '#shared/infra/logging/logger';
import { withSpan } from '#shared/infra/telemetry/spans';
import { AgentRunner, type AgentRunInput } from '#modules/ai-platform/application/ports/agent-runner.port';
import { validateAgentTeam, type AgentDefinition } from '#modules/ai-platform/domain/agent-definition';
import type { ToolDefinition } from '#modules/ai-platform/domain/tool-definition';
import { buildCatalogTools } from './catalog-tools.js';
import { OtelCallbackHandler } from './otel-callback-handler.js';
import { ToolBudget, truncate } from './tool-budget.js';

type Message = { role: 'user' | 'assistant'; content: string };

/**
 * AgentRunner backed by LangChain.js agents. Each AgentDefinition becomes a createAgent instance;
 * an agent listed as another agent's tool is called as a tool (the supervisor pattern), so the
 * entry agent decides when to delegate and the delegate starts from a clean context.
 */
@Injectable()
export class LangChainAgentRunner extends AgentRunner {
  run(input: AgentRunInput): Promise<string> {
    const problems = validateAgentTeam(input.team, input.businessTools.map((t) => t.id));
    if (problems.length) throw new Error(`Invalid agent team: ${problems.join(' ')}`);

    const agents = new Map(input.team.agents.map((a) => [a.id, a]));
    const businessTools = new Map(input.businessTools.map((t) => [t.id, t]));
    const budget = new ToolBudget(input.limits.maxToolCalls);
    const signal = AbortSignal.timeout(input.limits.timeoutMs);
    const fill = (text: string) => text.replace(/\{(\w+)\}/g, (match, key: string) => input.vars[key] ?? match);

    const invoke = (definition: AgentDefinition, messages: Message[]): Promise<string> =>
      withSpan(
        `invoke_agent ${definition.name}`,
        { 'gen_ai.operation.name': 'invoke_agent', 'gen_ai.agent.id': definition.id, 'gen_ai.agent.name': definition.name },
        async () => {
          input.onAgent?.({ agentId: definition.id, agentName: definition.name, status: 'started' });
          const agent = createAgent({ model: createChatModel(), tools: toolsOf(definition), systemPrompt: fill(definition.instructions) });
          const result = await agent.invoke(
            { messages },
            // The model spans nest under this agent's span.
            { recursionLimit: input.limits.maxToolCalls * 2 + 4, signal, callbacks: [new OtelCallbackHandler(context.active())] },
          );
          input.onAgent?.({ agentId: definition.id, agentName: definition.name, status: 'finished' });
          const last = result.messages.at(-1);
          return typeof last?.content === 'string' ? last.content : JSON.stringify(last?.content ?? '');
        },
      );

    const toolsOf = (definition: AgentDefinition): StructuredToolInterface[] =>
      definition.tools.flatMap<StructuredToolInterface>((source) => {
        if (source.kind === 'catalog') {
          return buildCatalogTools(input.actions, input.execute, (r) => input.onToolCall({ ...r, agentId: definition.id, agentName: definition.name }), budget);
        }
        if (source.kind === 'business') return [businessTool(businessTools.get(source.toolId)!, definition)];
        return [delegationTool(agents.get(source.agentId)!, definition)];
      });

    const businessTool = (def: ToolDefinition, caller: AgentDefinition) =>
      tool(
        async (args: unknown) => {
          if (!budget.take()) return budget.exhausted();
          const record = { actionId: def.id, kind: 'business' as const, agentId: caller.id, agentName: caller.name, input: args as Record<string, unknown> };
          try {
            const output = await def.run(args);
            const artifact = def.artifact?.(output);
            input.onToolCall({ ...record, status: 'success', summary: def.summarize(output), ...(artifact ? { artifact } : {}) });
            return truncate(JSON.stringify({ ok: true, data: output }));
          } catch (err) {
            const message = (err as Error).message;
            input.onToolCall({ ...record, status: 'error', summary: `${def.id} failed`, error: message });
            return JSON.stringify({ ok: false, code: 'invalid_arguments', message });
          }
        },
        { name: def.id, description: def.description, schema: def.input },
      );

    const delegationTool = (delegate: AgentDefinition, caller: AgentDefinition) =>
      tool(
        async ({ task }: { task: string }) => {
          const record = { actionId: delegate.id, kind: 'agent' as const, agentId: caller.id, agentName: caller.name, input: { task } };
          try {
            const answer = await invoke(delegate, [{ role: 'user', content: task }]);
            input.onToolCall({ ...record, status: 'success', summary: `Asked the ${delegate.name.toLowerCase()}` });
            return truncate(answer);
          } catch (err) {
            if (signal.aborted) throw err;
            const message = (err as Error).message;
            log('warn', 'agent.delegation_failed', { from: caller.id, to: delegate.id, error: message });
            input.onToolCall({ ...record, status: 'error', summary: `The ${delegate.name.toLowerCase()} failed`, error: message });
            return JSON.stringify({ ok: false, code: 'agent_failed', message });
          }
        },
        {
          name: delegate.id,
          description: fill(delegate.role),
          schema: z.object({ task: z.string().describe('The complete task, with every detail needed: names, IDs, texts and links.') }),
        },
      );

    return invoke(agents.get(input.team.entryAgentId)!, input.history);
  }
}
