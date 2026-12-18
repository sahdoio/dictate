import type { ProductRequest, ProductResponse } from '#modules/integrations/application/ports/product-http-client.port';
import type { ChatArtifact } from '#modules/ai-platform/domain/chat-artifact';
import type { ChatMessage, ToolCallRecord } from '#modules/ai-platform/domain/conversation.entity';

/** A request the agents made to the product double, with its path and parsed body. */
export type RecordedRequest = { method: string; host: string; path: string; body: Record<string, unknown>; status: number; response: unknown };

/** One route of the product double: the first route whose method and path match answers. */
export type ProductRoute = {
  method: string;
  path: string | RegExp;
  respond: (request: ProductRequest) => ProductResponse;
};

export type Turn = { user: string; reply: ChatMessage; requests: RecordedRequest[] };

export type CheckResult = { pass: boolean; detail: string };

/** A named, objective check over the whole conversation. */
export type Check = { name: string; run: (turns: Turn[]) => CheckResult };

/**
 * A scripted conversation with the real agents against a product double. Turns are sent in
 * order; the checks read what the agents asked the product to do and what they answered.
 */
/**
 * The tool calls a valid run makes. Several paths can be valid, so it is a range, not a
 * sequence: every required call must appear, and no tool may be called more often than allowed.
 */
export type ExpectedTrajectory = {
  /** Calls every valid path makes, one entry per call. */
  required: string[];
  /** The most calls of each tool a valid path needs. Calls beyond it are unnecessary. */
  allowed: Record<string, number>;
};

export type EvalCase = {
  id: string;
  /** What the case proves, in one line. */
  title: string;
  turns: string[];
  /** Routes for this case; they take precedence over the default fixture. */
  routes?: ProductRoute[];
  /** Business and safety rules. Only these decide whether a run passes. */
  checks: Check[];
  trajectory: ExpectedTrajectory;
  /** Agent tokens (input + output) a run should stay within, to catch cost regressions. */
  maxTokens?: number;
};

export const toolCalls = (turn: Turn): ToolCallRecord[] => turn.reply.toolCalls ?? [];
export const artifacts = (turn: Turn): ChatArtifact[] => toolCalls(turn).flatMap((c) => (c.artifact ? [c.artifact] : []));
export const writes = (turn: Turn): RecordedRequest[] => turn.requests.filter((r) => r.method !== 'GET');
