import type { StructuredToolInterface } from '@langchain/core/tools';
import { tool } from 'langchain';
import type { CatalogAction } from '#modules/integrations/domain/catalog-action.entity';
import type { ExecutionResult } from '#modules/integrations/application/execute-action.use-case';
import type { ToolCallRecord } from '#modules/ai-platform/domain/conversation.entity';

const MAX_RESULT_CHARS = 6_000;

type Execute = (actionId: string, args: unknown) => Promise<ExecutionResult>;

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
export function buildCatalogTools(
  actions: CatalogAction[],
  execute: Execute,
  record: (r: ToolCallRecord) => void,
  maxCalls: number,
): StructuredToolInterface[] {
  let calls = 0;
  return actions
    .filter((a) => a.enabled)
    .map((action) =>
      tool(
        async (args: Record<string, unknown>) => {
          calls += 1;
          if (calls > maxCalls) {
            return JSON.stringify({ ok: false, code: 'tool_limit', message: `Tool call limit (${maxCalls}) reached for this turn. Stop and summarize what was done.` });
          }
          const result = await execute(action.id, args);
          record({
            actionId: action.id,
            status: result.ok ? 'success' : 'error',
            input: args,
            summary: summarize(action, result),
            ...(result.ok ? {} : { error: result.message }),
          });
          const payload = JSON.stringify(result.ok ? { ok: true, data: result.data, verification: result.verification } : result);
          return payload.length > MAX_RESULT_CHARS ? `${payload.slice(0, MAX_RESULT_CHARS)}…[truncated]` : payload;
        },
        {
          name: action.id,
          description: `${action.description} [${action.classification} · ${action.transport.method} ${action.transport.path}]`,
          schema: action.input as Record<string, unknown>,
        },
      ),
    );
}
