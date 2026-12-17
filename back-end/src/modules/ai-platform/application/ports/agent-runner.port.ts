import type { CatalogAction } from '../../../integrations/domain/catalog-action.entity.js';
import type { ExecutionResult } from '../../../integrations/application/execute-action.use-case.js';
import type { ToolCallRecord } from '../../domain/conversation.entity.js';

export type AgentRunInput = {
  systemPrompt: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  /** Catalog actions the agent may call; each becomes one tool. */
  actions: CatalogAction[];
  execute: (actionId: string, args: unknown) => Promise<ExecutionResult>;
  onToolCall: (record: ToolCallRecord) => void;
  limits: { maxToolCalls: number; timeoutMs: number };
};

/** Runs one agent turn (model + tool loop) and returns the final assistant text. */
export abstract class AgentRunner {
  abstract run(input: AgentRunInput): Promise<string>;
}
