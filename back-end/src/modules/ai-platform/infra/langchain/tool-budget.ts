/** Longest tool result passed back to a model, in characters. */
export const MAX_RESULT_CHARS = 6_000;

/** The tool calls one chat turn may make, shared by every agent of the turn. */
export class ToolBudget {
  private used = 0;

  constructor(readonly max: number) {}

  /** Counts one call; false once the turn has used its budget. */
  take(): boolean {
    this.used += 1;
    return this.used <= this.max;
  }

  /** The tool result returned instead of running the tool. */
  exhausted(): string {
    return JSON.stringify({ ok: false, code: 'tool_limit', message: `Tool call limit (${this.max}) reached for this turn. Stop and summarize what was done.` });
  }
}

export function truncate(payload: string): string {
  return payload.length > MAX_RESULT_CHARS ? `${payload.slice(0, MAX_RESULT_CHARS)}…[truncated]` : payload;
}
