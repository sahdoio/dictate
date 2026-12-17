import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '#modules/audit/audit.module.js';
import { IntegrationsModule } from '#modules/integrations/integrations.module.js';
import { ChatUseCase } from './application/chat.use-case.js';
import { AgentRunner } from './application/ports/agent-runner.port.js';
import { ReplayReportStore } from './application/ports/replay-report-store.port.js';
import { ReplayCatalogUseCase } from './application/replay-catalog.use-case.js';
import { ConversationRepository } from './domain/conversation.repository.js';
import { ChatController } from './infra/http/chat.controller.js';
import { LangChainAgentRunner } from './infra/langchain/langchain-agent-runner.js';
import { ConversationOrmEntity } from './infra/persistence/conversation.orm-entity.js';
import { MessageOrmEntity } from './infra/persistence/message.orm-entity.js';
import { TypeOrmConversationRepository } from './infra/persistence/typeorm-conversation.repository.js';
import { FsReplayReportStore } from './infra/replay/fs-replay-report-store.js';

@Module({
  imports: [TypeOrmModule.forFeature([ConversationOrmEntity, MessageOrmEntity]), IntegrationsModule, AuditModule],
  controllers: [ChatController],
  providers: [
    ChatUseCase,
    ReplayCatalogUseCase,
    { provide: ConversationRepository, useClass: TypeOrmConversationRepository },
    { provide: AgentRunner, useClass: LangChainAgentRunner },
    { provide: ReplayReportStore, useClass: FsReplayReportStore },
  ],
})
export class AiPlatformModule {}
