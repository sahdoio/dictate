import { Injectable, NotFoundException } from '@nestjs/common';
import { newId } from '../../common/ids.js';
import { JsonStore } from '../../common/json-store.js';

export type ToolCallRecord = {
  actionId: string;
  status: 'success' | 'error';
  input: Record<string, unknown>;
  summary: string;
  error?: string;
};

export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolCallRecord[];
  createdAt: string;
};

export type Conversation = { id: string; userId: string; createdAt: string; messages: ChatMessage[] };

@Injectable()
export class ConversationRepository {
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
