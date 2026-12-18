import { tool } from 'langchain';
import type { CatalogAction } from '#modules/integrations/domain/catalog-action.entity';
import type { ExecutionResult } from '#modules/integrations/application/execute-action.use-case';
import type { ToolCallRecord } from '#modules/ai-platform/domain/conversation.entity';
import { truncate, type ToolBudget } from './tool-budget.js';

type Execute = (actionId: string, args: unknown) => Promise<ExecutionResult>;

/** The id of the resource a result created or returned, when it has one. */
function idOf(data: unknown): string | undefined {
  const id = data && typeof data === 'object' && 'id' in data ? (data as { id: unknown }).id : undefined;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : undefined;
}

/** Short human summary of a result for the chat step list. */
export function summarize(action: CatalogAction, result: ExecutionResult): string {
  if (!result.ok) return `${action.name} failed`;
  const data = result.data as Record<string, unknown> | null;
  const id = data && typeof data === 'object' && 'id' in data ? ` #${String(data.id)}` : '';
  const count =
    data && typeof data === 'object'
      ? Object.values(data).find((v): v is unknown[] => Array.isArray(v))?.length
      : undefined;
  const verified = result.verification ? ` · ${result.verification.detail}` : '';
  return `${action.name}${id}${count !== undefined ? ` (${count} items)` : ''}${verified}`;
}

/**
 * Builds one LangChain tool per enabled catalog action. Tools are generated, never hand-written:
 * a new action in the catalog becomes a new tool automatically.
 */
export function buildCatalogTools(actions: CatalogAction[], execute: Execute, record: (r: ToolCallRecord) => void, budget: ToolBudget) {
  return actions
    .filter((a) => a.enabled)
    .map((action) =>
      tool(
        async (args: Record<string, unknown>) => {
          if (!budget.take()) return budget.exhausted();
          const result = await execute(action.id, args);
          const resultId = result.ok ? idOf(result.data) : undefined;
          record({
            actionId: action.id,
            kind: 'action',
            ...(resultId ? { resultId } : {}),
            status: result.ok ? 'success' : 'error',
            input: args,
            summary: summarize(action, result),
            ...(result.ok ? {} : { error: result.message }),
          });
          const payload = JSON.stringify(result.ok ? { ok: true, data: result.data, verification: result.verification } : result);
          return truncate(payload);
        },
        {
          name: action.id,
          description: `${action.description} [${action.classification} · ${action.transport.method} ${action.transport.path}]`,
          schema: action.input as Record<string, unknown>,
        },
      ),
    );
}
