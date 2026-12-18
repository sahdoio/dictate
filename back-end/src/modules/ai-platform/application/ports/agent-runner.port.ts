import type { CatalogAction } from '#modules/integrations/domain/catalog-action.entity.js';
import type { ExecutionResult } from '#modules/integrations/application/execute-action.use-case.js';
import type { AgentTeam } from '#modules/ai-platform/domain/agent-definition.js';
import type { ToolCallRecord } from '#modules/ai-platform/domain/conversation.entity.js';
import type { ToolDefinition } from '#modules/ai-platform/domain/tool-definition.js';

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
  /** maxToolCalls counts every tool call of the turn, across all agents. */
  limits: { maxToolCalls: number; timeoutMs: number };
};

/** Runs one chat turn with a team of agents (model + tool loops) and returns the entry agent's final text. */
export abstract class AgentRunner {
  abstract run(input: AgentRunInput): Promise<string>;
}
