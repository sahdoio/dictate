import { Injectable, NotFoundException } from '@nestjs/common';
import { brevoIntegration } from './brevo/brevo.integration.js';
import type { IntegrationDefinition } from '#modules/integrations/domain/integration-definition.js';
import { IntegrationRegistry } from '#modules/integrations/domain/integration-registry.js';

@Injectable()
export class StaticIntegrationRegistry extends IntegrationRegistry {
  private readonly integrations: IntegrationDefinition[] = [brevoIntegration];

  get(id: string): IntegrationDefinition {
    const found = this.integrations.find((i) => i.id === id);
    if (!found) throw new NotFoundException(`Unknown integration "${id}".`);
    return found;
  }

  /** Matches a pasted product URL (or bare domain) to an integration by its domain. */
  resolveUrl(raw: string): IntegrationDefinition {
    let host: string;
    try {
      host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase();
    } catch {
      throw new NotFoundException('That does not look like a valid URL.');
    }
    const found = this.integrations.find((i) => i.domains.some((d) => host === d || host.endsWith(`.${d}`)));
    if (!found) throw new NotFoundException(`Dictate does not support ${host} yet. Supported: ${this.integrations.map((i) => i.name).join(', ')}.`);
    return found;
  }
}
