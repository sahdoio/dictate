import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { ChatUseCase } from './application/chat.use-case.js';
import { AgentRunner } from './application/ports/agent-runner.port.js';
import { ConversationRepository } from './domain/conversation.repository.js';
import { ChatController } from './infra/http/chat.controller.js';
import { LangChainAgentRunner } from './infra/langchain/langchain-agent-runner.js';
import { JsonConversationRepository } from './infra/persistence/json-conversation.repository.js';

@Module({
  imports: [IntegrationsModule],
  controllers: [ChatController],
  providers: [
    ChatUseCase,
    { provide: ConversationRepository, useClass: JsonConversationRepository },
    { provide: AgentRunner, useClass: LangChainAgentRunner },
  ],
})
export class AiPlatformModule {}
