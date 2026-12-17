import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { ChatController } from './chat.controller.js';
import { ChatUseCase } from './chat.use-case.js';
import { ConversationRepository } from './conversation.repository.js';

@Module({
  imports: [IntegrationsModule],
  controllers: [ChatController],
  providers: [ChatUseCase, ConversationRepository],
})
export class AiPlatformModule {}
