import { Body, Controller, Delete, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUserId } from '#modules/iam/infra/http/auth.decorators.js';
import { IntegrationRegistry } from '#modules/integrations/domain/integration-registry.js';
import { ConnectionUseCases } from '#modules/integrations/application/connection.use-cases.js';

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
  get(@CurrentUserId() userId: string) {
    return this.useCases.view(userId);
  }

  @Post('connection')
  @HttpCode(200)
  connect(@CurrentUserId() userId: string, @Body() body: { integrationId?: string; apiKey?: string }) {
    return this.useCases.connect(userId, body?.integrationId ?? 'brevo', body?.apiKey ?? '');
  }

  @Post('connection/private-access')
  @HttpCode(200)
  privateAccess(@CurrentUserId() userId: string, @Body() body: { credential?: string }) {
    return this.useCases.setPrivateAccess(userId, body?.credential ?? '');
  }

  @Delete('connection/private-access')
  clearPrivateAccess(@CurrentUserId() userId: string) {
    return this.useCases.clearPrivateAccess(userId);
  }

  @Delete('connection')
  disconnect(@CurrentUserId() userId: string) {
    return this.useCases.disconnect(userId);
  }
}
