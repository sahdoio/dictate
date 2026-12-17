import { Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '../../../../shared/domain/ids.js';
import { JsonStore } from '../../../../shared/infra/persistence/json-store.js';
import { ConversationRepository } from '../../domain/conversation.repository.js';
import { type ChatMessage, type Conversation } from '../../domain/conversation.entity.js';

@Injectable()
export class JsonConversationRepository extends ConversationRepository {
  private readonly store = new JsonStore<Record<string, Conversation>>('conversations.json');

  create(userId: string): Conversation {
    const conv: Conversation = { id: newId('conv'), userId, createdAt: new Date().toISOString(), messages: [] };
    const all = this.store.read() ?? {};
    all[conv.id] = conv;
    this.store.write(all);
    return conv;
  }

  get(userId: string, id: string): Conversation {
    const conv = this.store.read()?.[id];
    if (!conv || conv.userId !== userId) throw new NotFoundException('Conversation not found.');
    return conv;
  }

  append(userId: string, id: string, ...messages: ChatMessage[]): Conversation {
    const all = this.store.read() ?? {};
    const conv = all[id];
    if (!conv || conv.userId !== userId) throw new NotFoundException('Conversation not found.');
    conv.messages.push(...messages);
    this.store.write(all);
    return conv;
  }
}
