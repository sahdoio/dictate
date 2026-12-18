import type { z } from 'zod';

/**
 * A business tool: deterministic work an agent should not do in its head (dates, prices, copy
 * checks). Declared as data with a Zod input schema; the runtime turns it into a model tool.
 */
export type ToolDefinition<I extends z.ZodType = z.ZodType, O = unknown> = {
  id: string;
  description: string;
  input: I;
  run: (input: z.infer<I>) => O | Promise<O>;
  /** One line for the chat step list. */
  summarize: (output: O) => string;
};
