import { Body, Controller, Delete, Get, HttpCode, Post, Query } from '@nestjs/common';
import { currentUserId } from '../../iam/current-user.js';
import { IntegrationRegistry } from '../integration-registry.service.js';
import { ConnectionUseCases } from './connection.use-cases.js';

@Controller()
export class ConnectionController {
  constructor(
    private readonly registry: IntegrationRegistry,
    private readonly useCases: ConnectionUseCases,
  ) {}

  @Get('integrations/resolve')
  resolve(@Query('url') url: string) {
    const i = this.registry.resolveUrl(url ?? '');
    return { integration: { id: i.id, name: i.name, domains: i.domains, authMethods: i.authMethods } };
  }

  @Get('connection')
  get() {
    return this.useCases.view(currentUserId());
  }

  @Post('connection')
  @HttpCode(200)
  connect(@Body() body: { integrationId?: string; apiKey?: string }) {
    return this.useCases.connect(currentUserId(), body?.integrationId ?? 'brevo', body?.apiKey ?? '');
  }

  @Post('connection/private-access')
  @HttpCode(200)
  privateAccess(@Body() body: { credential?: string }) {
    return this.useCases.setPrivateAccess(currentUserId(), body?.credential ?? '');
  }

  @Delete('connection')
  disconnect() {
    return this.useCases.disconnect(currentUserId());
  }
}
