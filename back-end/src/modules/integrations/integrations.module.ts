import { Module } from '@nestjs/common';
import { CatalogController } from './catalog/catalog.controller.js';
import { CatalogRepository } from './catalog/catalog.repository.js';
import { ConnectionController } from './connection/connection.controller.js';
import { ConnectionRepository } from './connection/connection.repository.js';
import { ConnectionUseCases } from './connection/connection.use-cases.js';
import { DiscoveryController } from './discovery/discovery.controller.js';
import { RunDiscoveryUseCase } from './discovery/run-discovery.use-case.js';
import { ActionExecutor } from './executor/action-executor.service.js';
import { IntegrationRegistry } from './integration-registry.service.js';

@Module({
  controllers: [ConnectionController, DiscoveryController, CatalogController],
  providers: [IntegrationRegistry, ConnectionRepository, ConnectionUseCases, CatalogRepository, RunDiscoveryUseCase, ActionExecutor],
  exports: [CatalogRepository, ConnectionRepository, ActionExecutor],
})
export class IntegrationsModule {}
