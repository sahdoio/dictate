import type { IntegrationDefinition } from './integration-definition';

/** Knows which products Dictate supports and matches a pasted URL to one of them. */
export abstract class IntegrationRegistry {
  abstract get(id: string): IntegrationDefinition;
  abstract resolveUrl(url: string): IntegrationDefinition;
}
