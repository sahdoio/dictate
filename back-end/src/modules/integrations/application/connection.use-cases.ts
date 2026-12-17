import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuditTrail } from '#modules/audit/application/audit-trail.js';
import { log } from '#shared/infra/logging/logger.js';
import { ConnectionRepository } from '#modules/integrations/domain/connection.repository.js';
import { InvalidCredentialError } from '#modules/integrations/domain/errors.js';
import { IntegrationRegistry } from '#modules/integrations/domain/integration-registry.js';
import type { PrivateAccessGuide } from '#modules/integrations/domain/integration-definition.js';

export type ConnectionView = {
  status: 'connected' | 'missing';
  integrationId?: string;
  account?: { email?: string; companyName?: string };
  privateAccess: 'configured' | 'missing';
  /** When the private credential was last saved. Never the credential itself. */
  privateAccessUpdatedAt?: string;
  /** How to obtain the private credential, when the product has private actions. */
  privateAccessGuide?: PrivateAccessGuide & { actions: { id: string; name: string }[] };
  suggestions: string[];
};

/**
 * Accepts the credential as people copy it from developer tools: the bare value, the whole
 * "Cookie: ..." header line, or a value wrapped over several lines.
 */
export function normalizePrivateCredential(raw: string, credentialName: string): string {
  let value = (raw ?? '').replace(/[\r\n]+/g, ' ').trim();
  const prefix = new RegExp(`^${credentialName.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\s*:\\s*`, 'i');
  value = value.replace(prefix, '').trim();
  if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1).trim();
  return value;
}

@Injectable()
export class ConnectionUseCases {
  constructor(
    private readonly registry: IntegrationRegistry,
    private readonly connections: ConnectionRepository,
    private readonly audit: AuditTrail,
  ) {}

  view(userId: string): ConnectionView {
    const c = this.connections.find(userId);
    if (!c) return { status: 'missing', privateAccess: 'missing', suggestions: [] };
    const integration = this.registry.get(c.integrationId);
    return {
      status: 'connected',
      integrationId: c.integrationId,
      account: c.account,
      privateAccess: c.hasPrivateCredential ? 'configured' : 'missing',
      privateAccessUpdatedAt: c.privateCredentialSetAt,
      privateAccessGuide: integration.privateAccess && {
        ...integration.privateAccess,
        actions: integration.privateActions.map((p) => ({ id: p.action.id, name: p.action.name })),
      },
      suggestions: integration.suggestions,
    };
  }

  async connect(userId: string, integrationId: string, apiKey: string): Promise<ConnectionView> {
    const key = apiKey?.trim();
    if (!key) throw new BadRequestException('Paste an API key.');
    const integration = this.registry.get(integrationId);
    try {
      const account = await integration.validateApiKey(key);
      this.connections.save(userId, integration.id, account, key);
      log('info', 'connection.connected', { integrationId });
      await this.audit.record({ userId, type: 'connection.connected', status: 'success', payload: { integrationId: integration.id, account } });
      return this.view(userId);
    } catch (err) {
      log('warn', 'connection.failed', { integrationId, error: (err as Error).message });
      await this.audit.record({ userId, type: 'connection.failed', status: 'error', payload: { integrationId }, error: (err as Error).message });
      if (err instanceof InvalidCredentialError) throw new UnauthorizedException(err.message);
      throw new BadRequestException(`Could not validate the key: ${(err as Error).message}`);
    }
  }

  async setPrivateAccess(userId: string, credential: string): Promise<ConnectionView> {
    const connection = this.connections.find(userId);
    if (!connection) throw new BadRequestException('Connect the product with an API key first.');
    const guide = this.registry.get(connection.integrationId).privateAccess;
    if (!guide) throw new BadRequestException('This product has no private actions.');

    const value = normalizePrivateCredential(credential, guide.credentialName);
    if (!value) throw new BadRequestException(`Paste the ${guide.credentialName} value.`);
    if (/^xkeysib-/i.test(value)) throw new BadRequestException(`That is an API key. Paste the ${guide.credentialName} value copied from the browser instead.`);
    if (guide.credentialName.toLowerCase() === 'cookie' && !value.includes('=')) {
      throw new BadRequestException('That does not look like a cookie. A cookie is a list of name=value pairs separated by semicolons.');
    }

    this.connections.setPrivateCredential(userId, value);
    log('info', 'connection.private_access_configured');
    await this.audit.record({ userId, type: 'connection.private_access_configured', status: 'success' });
    return this.view(userId);
  }

  async clearPrivateAccess(userId: string): Promise<ConnectionView> {
    if (!this.connections.find(userId)) throw new BadRequestException('No product is connected.');
    this.connections.clearPrivateCredential(userId);
    log('info', 'connection.private_access_removed');
    await this.audit.record({ userId, type: 'connection.private_access_removed', status: 'success' });
    return this.view(userId);
  }

  async disconnect(userId: string): Promise<ConnectionView> {
    const integrationId = this.connections.find(userId)?.integrationId;
    this.connections.delete(userId);
    await this.audit.record({ userId, type: 'connection.disconnected', status: 'success', payload: { integrationId } });
    return this.view(userId);
  }
}
