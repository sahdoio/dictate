import { Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUserId } from '#modules/iam/infra/http/auth.decorators.js';
import { RunDiscoveryUseCase } from '#modules/integrations/application/run-discovery.use-case.js';

@Controller('discovery/runs')
export class DiscoveryController {
  constructor(private readonly discovery: RunDiscoveryUseCase) {}

  @Post()
  start(@CurrentUserId() userId: string) {
    return this.discovery.start(userId);
  }

  @Get('latest')
  latest(@CurrentUserId() userId: string) {
    return this.discovery.latest(userId);
  }

  @Get(':id')
  get(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.discovery.get(userId, id);
  }
}
