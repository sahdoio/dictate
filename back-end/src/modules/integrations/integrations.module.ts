import { AuditModule } from '#modules/audit/audit.module.js';
import { Module } from '@nestjs/common';
import { ConnectionUseCases } from './application/connection.use-cases.js';
import { ExecuteActionUseCase } from './application/execute-action.use-case.js';
import { ActionEnricher } from './application/ports/action-enricher.port.js';
import { ApiSpecFetcher } from './application/ports/api-spec-fetcher.port.js';
import { EvidenceStore } from './application/ports/evidence-store.port.js';
import { ProductHttpClient } from './application/ports/product-http-client.port.js';
import { RunDiscoveryUseCase } from './application/run-discovery.use-case.js';
import { CatalogRepository } from './domain/catalog.repository.js';
import { ConnectionRepository } from './domain/connection.repository.js';
import { DiscoveryRunRepository } from './domain/discovery-run.repository.js';
import { IntegrationRegistry } from './domain/integration-registry.js';
import { FsEvidenceStore } from './infra/evidence/fs-evidence-store.js';
import { FetchProductHttpClient } from './infra/http-client/fetch-product-http-client.js';
import { CatalogController } from './infra/http/catalog.controller.js';
import { ConnectionController } from './infra/http/connection.controller.js';
import { DiscoveryController } from './infra/http/discovery.controller.js';
import { StaticIntegrationRegistry } from './infra/integration-registry.js';
import { LlmActionEnricher } from './infra/llm/llm-action-enricher.js';
import { HttpApiSpecFetcher } from './infra/openapi/http-api-spec-fetcher.js';
import { JsonCatalogRepository } from './infra/persistence/json-catalog.repository.js';
import { JsonConnectionRepository } from './infra/persistence/json-connection.repository.js';
import { JsonDiscoveryRunRepository } from './infra/persistence/json-discovery-run.repository.js';

@Module({
  imports: [AuditModule],
  controllers: [ConnectionController, DiscoveryController, CatalogController],
  providers: [
    // application
    ConnectionUseCases,
    RunDiscoveryUseCase,
    ExecuteActionUseCase,
    // ports → adapters
    { provide: IntegrationRegistry, useClass: StaticIntegrationRegistry },
    { provide: ConnectionRepository, useClass: JsonConnectionRepository },
    { provide: CatalogRepository, useClass: JsonCatalogRepository },
    { provide: DiscoveryRunRepository, useClass: JsonDiscoveryRunRepository },
    { provide: ApiSpecFetcher, useClass: HttpApiSpecFetcher },
    { provide: ActionEnricher, useClass: LlmActionEnricher },
    { provide: ProductHttpClient, useClass: FetchProductHttpClient },
    { provide: EvidenceStore, useClass: FsEvidenceStore },
  ],
  exports: [CatalogRepository, ConnectionRepository, ExecuteActionUseCase, IntegrationRegistry],
})
export class IntegrationsModule {}
