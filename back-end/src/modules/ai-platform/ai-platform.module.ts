import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '#modules/audit/audit.module';
import { IntegrationsModule } from '#modules/integrations/integrations.module';
import { ChatUseCase } from './application/chat.use-case';
import { AgentRunner } from './application/ports/agent-runner.port';
import { ConversationRepository } from './domain/conversation.repository';
import { ChatController } from './infra/http/chat.controller';
import { LangChainAgentRunner } from './infra/langchain/langchain-agent-runner';
import { ConversationOrmEntity } from './infra/persistence/conversation.orm-entity';
import { MessageOrmEntity } from './infra/persistence/message.orm-entity';
import { TypeOrmConversationRepository } from './infra/persistence/typeorm-conversation.repository';

@Module({
  imports: [TypeOrmModule.forFeature([ConversationOrmEntity, MessageOrmEntity]), IntegrationsModule, AuditModule],
  controllers: [ChatController],
  providers: [
    ChatUseCase,
    { provide: ConversationRepository, useClass: TypeOrmConversationRepository },
    { provide: AgentRunner, useClass: LangChainAgentRunner },
  ],
})
export class AiPlatformModule {}
