import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { currentUserId } from '../iam/current-user.js';
import { ChatUseCase } from './chat.use-case.js';

@Controller('chat/conversations')
export class ChatController {
  constructor(private readonly chat: ChatUseCase) {}

  @Post()
  create() {
    return this.chat.create(currentUserId());
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.chat.get(currentUserId(), id);
  }

  @Post(':id/messages')
  @HttpCode(200)
  send(@Param('id') id: string, @Body() body: { message?: string }) {
    return this.chat.send(currentUserId(), id, body?.message ?? '');
  }
}
