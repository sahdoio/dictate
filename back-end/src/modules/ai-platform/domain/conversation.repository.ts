import type { ChatMessage, Conversation, ConversationSummary } from './conversation.entity.js';

export abstract class ConversationRepository {
  abstract create(userId: string): Promise<Conversation>;
  /** The conversation with its messages in order, or null when it does not exist or belongs to another user. */
  abstract findById(userId: string, id: string): Promise<Conversation | null>;
  /** Stores the messages in order, in one transaction, and returns them with their ids. */
  /** The user's conversations that have at least one message, most recently active first. */
  abstract listByUser(userId: string, limit: number): Promise<ConversationSummary[]>;
  abstract append(conversationId: string, messages: ChatMessage[]): Promise<ChatMessage[]>;
}
