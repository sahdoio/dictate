import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';
import type { ToolCallRecord } from '#modules/ai-platform/domain/conversation.entity.js';

@Entity('messages')
export class MessageOrmEntity {
  @PrimaryColumn({ type: 'varchar', length: 40 })
  id: string;

  /** Identity column filled by PostgreSQL; orders the messages of a conversation. */
  @Column({ type: 'bigint', insert: false, update: false })
  seq: string;

  /** Foreign key to conversations (ON DELETE CASCADE in the migration); no ORM relation is needed. */
  @Column({ name: 'conversation_id', type: 'varchar', length: 40 })
  conversationId: string;

  @Column({ type: 'varchar', length: 16 })
  role: 'user' | 'assistant';

  @Column({ type: 'text' })
  content: string;

  @Column({ name: 'tool_calls', type: 'jsonb', nullable: true })
  toolCalls: ToolCallRecord[] | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
