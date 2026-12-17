import { Controller, Get, Param, Post } from '@nestjs/common';
import { currentUserId } from '../../iam/current-user.js';
import { RunDiscoveryUseCase } from './run-discovery.use-case.js';

@Controller('discovery/runs')
export class DiscoveryController {
  constructor(private readonly discovery: RunDiscoveryUseCase) {}

  @Post()
  start() {
    return this.discovery.start(currentUserId());
  }

  @Get('latest')
  latest() {
    return this.discovery.latest(currentUserId());
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.discovery.get(id);
  }
}
