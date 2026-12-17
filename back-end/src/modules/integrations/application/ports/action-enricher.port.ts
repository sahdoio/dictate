import type { ExtractedOperation } from '#modules/integrations/application/openapi-parser.js';

export type Enrichment = {
  operationId: string;
  name: string;
  description: string;
  category: string;
  effect: 'read' | 'write' | 'destructive' | 'outbound';
};

export type EnrichmentResult = { byId: Map<string, Enrichment>; usedLlm: boolean; note?: string };

/** Adds business semantics (name, description, category, effect) to documented operations. */
export abstract class ActionEnricher {
  abstract enrich(operations: ExtractedOperation[]): Promise<EnrichmentResult>;
}
