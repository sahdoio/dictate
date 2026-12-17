import { AuditModule } from '#modules/audit/audit.module';
import { Module } from '@nestjs/common';
import { ConnectionUseCases } from './application/connection.use-cases';
import { ExecuteActionUseCase } from './application/execute-action.use-case';
import { ActionEnricher } from './application/ports/action-enricher.port';
import { ApiSpecFetcher } from './application/ports/api-spec-fetcher.port';
import { EvidenceStore } from './application/ports/evidence-store.port';
import { ProductHttpClient } from './application/ports/product-http-client.port';
import { RunDiscoveryUseCase } from './application/run-discovery.use-case';
import { CatalogRepository } from './domain/catalog.repository';
import { ConnectionRepository } from './domain/connection.repository';
import { DiscoveryRunRepository } from './domain/discovery-run.repository';
import { IntegrationRegistry } from './domain/integration-registry';
import { FsEvidenceStore } from './infra/evidence/fs-evidence-store';
import { FetchProductHttpClient } from './infra/http-client/fetch-product-http-client';
import { CatalogController } from './infra/http/catalog.controller';
import { ConnectionController } from './infra/http/connection.controller';
import { DiscoveryController } from './infra/http/discovery.controller';
import { StaticIntegrationRegistry } from './infra/integration-registry';
import { LlmActionEnricher } from './infra/llm/llm-action-enricher';
import { HttpApiSpecFetcher } from './infra/openapi/http-api-spec-fetcher';
import { JsonCatalogRepository } from './infra/persistence/json-catalog.repository';
import { JsonConnectionRepository } from './infra/persistence/json-connection.repository';
import { JsonDiscoveryRunRepository } from './infra/persistence/json-discovery-run.repository';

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
  exports: [CatalogRepository, ConnectionRepository, ExecuteActionUseCase],
})
export class IntegrationsModule {}
