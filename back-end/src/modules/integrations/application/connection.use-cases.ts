import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { log } from '../../../shared/infra/logging/logger.js';
import { ConnectionRepository } from '../domain/connection.repository.js';
import { InvalidCredentialError } from '../domain/errors.js';
import { IntegrationRegistry } from '../domain/integration-registry.js';

export type ConnectionView = {
  status: 'connected' | 'missing';
  integrationId?: string;
  account?: { email?: string; companyName?: string };
  privateAccess: 'configured' | 'missing';
  suggestions: string[];
};

@Injectable()
export class ConnectionUseCases {
  constructor(
    private readonly registry: IntegrationRegistry,
    private readonly connections: ConnectionRepository,
  ) {}

  view(userId: string): ConnectionView {
    const c = this.connections.find(userId);
    if (!c) return { status: 'missing', privateAccess: 'missing', suggestions: [] };
    return {
      status: 'connected',
      integrationId: c.integrationId,
      account: c.account,
      privateAccess: c.hasPrivateCredential ? 'configured' : 'missing',
      suggestions: this.registry.get(c.integrationId).suggestions,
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
      return this.view(userId);
    } catch (err) {
      log('warn', 'connection.failed', { integrationId, error: (err as Error).message });
      if (err instanceof InvalidCredentialError) throw new UnauthorizedException(err.message);
      throw new BadRequestException(`Could not validate the key: ${(err as Error).message}`);
    }
  }

  setPrivateAccess(userId: string, credential: string): ConnectionView {
    if (!this.connections.find(userId)) throw new BadRequestException('Connect the product with an API key first.');
    if (!credential?.trim()) throw new BadRequestException('Paste the credential.');
    this.connections.setPrivateCredential(userId, credential.trim());
    log('info', 'connection.private_access_configured');
    return this.view(userId);
  }

  disconnect(userId: string): ConnectionView {
    this.connections.delete(userId);
    return this.view(userId);
  }
}
