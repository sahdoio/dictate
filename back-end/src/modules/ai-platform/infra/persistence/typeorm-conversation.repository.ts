import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { newId } from '#shared/domain/ids.js';
import { type ChatMessage, type Conversation, type ConversationSummary } from '#modules/ai-platform/domain/conversation.entity.js';
import { ConversationRepository } from '#modules/ai-platform/domain/conversation.repository.js';
import { ConversationOrmEntity } from './conversation.orm-entity.js';
import { MessageOrmEntity } from './message.orm-entity.js';

const toMessage = (row: MessageOrmEntity): ChatMessage => ({
  id: row.id,
  role: row.role,
  content: row.content,
  ...(row.toolCalls ? { toolCalls: row.toolCalls } : {}),
  createdAt: row.createdAt.toISOString(),
});

@Injectable()
export class TypeOrmConversationRepository extends ConversationRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {
    super();
  }

  async create(userId: string): Promise<Conversation> {
    const row = await this.dataSource.getRepository(ConversationOrmEntity).save({ id: newId('conv'), userId });
    return { id: row.id, userId: row.userId, createdAt: row.createdAt.toISOString(), messages: [] };
  }

  async findById(userId: string, id: string): Promise<Conversation | null> {
    const row = await this.dataSource.getRepository(ConversationOrmEntity).findOneBy({ id, userId });
    if (!row) return null;
    const messages = await this.dataSource
      .getRepository(MessageOrmEntity)
      .find({ where: { conversationId: id }, order: { seq: 'ASC' } });
    return { id: row.id, userId: row.userId, createdAt: row.createdAt.toISOString(), messages: messages.map(toMessage) };
  }

  async listByUser(userId: string, limit: number): Promise<ConversationSummary[]> {
    const rows = await this.dataSource
      .getRepository(ConversationOrmEntity)
      .createQueryBuilder('c')
      .select('c.id', 'id')
      .addSelect('c.updated_at', 'updatedAt')
      .addSelect((sub) =>
        sub
          .select('m.content')
          .from(MessageOrmEntity, 'm')
          .where('m.conversation_id = c.id')
          .andWhere("m.role = 'user'")
          .orderBy('m.seq', 'ASC')
          .limit(1),
      'title')
      .where('c.user_id = :userId', { userId })
      .andWhere('EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = c.id)')
      .orderBy('c.updated_at', 'DESC')
      .limit(limit)
      .getRawMany<{ id: string; updatedAt: Date; title: string | null }>();
    return rows.map((r) => ({ id: r.id, title: r.title ?? 'Untitled', updatedAt: new Date(r.updatedAt).toISOString() }));
  }

  append(conversationId: string, messages: ChatMessage[]): Promise<ChatMessage[]> {
    return this.dataSource.transaction(async (manager) => {
      const stored: ChatMessage[] = [];
      // One insert per message, in order, so "seq" follows the conversation order.
      for (const message of messages) {
        const row = await manager.getRepository(MessageOrmEntity).save({
          id: newId('msg'),
          conversationId,
          role: message.role,
          content: message.content,
          toolCalls: message.toolCalls ?? null,
          createdAt: new Date(message.createdAt),
        });
        stored.push({ ...message, id: row.id });
      }
      await manager.getRepository(ConversationOrmEntity).update({ id: conversationId }, { updatedAt: new Date() });
      return stored;
    });
  }
}
