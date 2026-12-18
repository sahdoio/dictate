import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUserId } from '#modules/iam/infra/http/auth.decorators';
import { ChatUseCase } from '#modules/ai-platform/application/chat.use-case';

@Controller('chat/conversations')
export class ChatController {
  constructor(private readonly chat: ChatUseCase) {}

  @Get()
  list(@CurrentUserId() userId: string) {
    return this.chat.list(userId);
  }

  @Post()
  create(@CurrentUserId() userId: string) {
    return this.chat.create(userId);
  }

  @Get(':id')
  get(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.chat.get(userId, id);
  }

  /** Streams the turn as NDJSON: agent activity and steps as they happen, then the message. */
  @Post(':id/messages/stream')
  @HttpCode(200)
  stream(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: { message?: string }) {
    return this.chat.stream(userId, id, body?.message ?? '');
  }

  @Post(':id/messages')
  @HttpCode(200)
  send(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: { message?: string }) {
    return this.chat.send(userId, id, body?.message ?? '');
  }
}
