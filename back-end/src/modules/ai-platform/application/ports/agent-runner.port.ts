import type { CatalogAction } from '#modules/integrations/domain/catalog-action.entity';
import type { ExecutionResult } from '#modules/integrations/application/execute-action.use-case';
import type { AgentTeam } from '#modules/ai-platform/domain/agent-definition';
import type { ToolCallRecord } from '#modules/ai-platform/domain/conversation.entity';
import type { ToolDefinition } from '#modules/ai-platform/domain/tool-definition';

export type AgentActivity = { agentId: string; agentName: string; status: 'started' | 'finished' };

export type AgentRunInput = {
  /** The agents to build; the entry agent receives the conversation. */
  team: AgentTeam;
  /** Business tools the agents may name in their definitions. */
  businessTools: ToolDefinition[];
  /** Values for the {placeholders} in the agents' instructions and roles. */
  vars: Record<string, string>;
  history: { role: 'user' | 'assistant'; content: string }[];
  /** Catalog actions for agents with a catalog tool source; each becomes one tool. */
  actions: CatalogAction[];
  execute: (actionId: string, args: unknown) => Promise<ExecutionResult>;
  onToolCall: (record: ToolCallRecord) => void;
  /** Called when an agent starts and finishes working, so the chat can show who is busy. */
  onAgent?: (event: AgentActivity) => void;
  /** maxToolCalls counts every tool call of the turn, across all agents. */
  limits: { maxToolCalls: number; timeoutMs: number };
};

/** Runs one chat turn with a team of agents (model + tool loops) and returns the entry agent's final text. */
export abstract class AgentRunner {
  abstract run(input: AgentRunInput): Promise<string>;
}
