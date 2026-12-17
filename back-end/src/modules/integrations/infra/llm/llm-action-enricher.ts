import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { createChatModel } from '#shared/infra/llm/chat-model.factory.js';
import { log } from '#shared/infra/logging/logger.js';
import type { ExtractedOperation } from '#modules/integrations/application/openapi-parser.js';
import { ActionEnricher, type Enrichment, type EnrichmentResult } from '#modules/integrations/application/ports/action-enricher.port.js';

const EnrichmentSchema = z.object({
  actions: z.array(
    z.object({
      operationId: z.string(),
      name: z.string().describe('Short business name, e.g. "Add contacts to a list"'),
      description: z
        .string()
        .describe('One or two sentences in business language telling an AI agent when to use this action and what it returns.'),
      category: z.string().describe('Business area, e.g. "Contacts", "Lists", "Email campaigns", "Automation", "Account"'),
      effect: z
        .enum(['read', 'write', 'destructive', 'outbound'])
        .describe('read = no changes; write = creates/updates data; destructive = deletes data; outbound = sends messages or exports to third parties'),
    }),
  ),
});

const SYSTEM = `You turn documented API operations into a catalog of business actions for an AI agent.
For every operation you receive, return exactly one entry with the same operationId.
Write names and descriptions for a marketer, not a developer. Mention key required inputs.
Classify the effect conservatively: anything that sends email/SMS, sends tests or reports, or exports data is "outbound"; anything that deletes or removes is "destructive".`;

const BATCH = 20;

/** Uses the LLM to add business semantics. Falls back to the documented summary if the model is unavailable. */
@Injectable()
export class LlmActionEnricher extends ActionEnricher {
  async enrich(ops: ExtractedOperation[]): Promise<EnrichmentResult> {
  const byId = new Map<string, Enrichment>();
  try {
    const model = createChatModel({ maxTokens: 4_000 }).withStructuredOutput(EnrichmentSchema, { name: 'catalog_actions' });
    const batches: ExtractedOperation[][] = [];
    for (let i = 0; i < ops.length; i += BATCH) batches.push(ops.slice(i, i + BATCH));

    const results = await Promise.all(
      batches.map((batch) =>
        model.invoke([
          { role: 'system', content: SYSTEM },
          {
            role: 'user',
            content: JSON.stringify(
              batch.map((o) => ({
                operationId: o.operationId,
                method: o.method,
                path: o.path,
                tag: o.tag,
                summary: o.summary,
                inputs: Object.keys((o.input.properties as object) ?? {}),
              })),
            ),
          },
        ]),
      ),
    );
    for (const r of results) for (const a of r.actions) byId.set(a.operationId, a);
    return { byId, usedLlm: true };
  } catch (err) {
    log('warn', 'discovery.enrichment_fallback', { error: (err as Error).message });
    return { byId, usedLlm: false, note: `LLM enrichment unavailable (${(err as Error).message}); used documented summaries.` };
  }
}
}
