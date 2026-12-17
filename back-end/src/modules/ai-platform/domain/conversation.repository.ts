import type { ChatMessage, Conversation } from './conversation.entity.js';

export abstract class ConversationRepository {
  abstract create(userId: string): Conversation;
  /** Throws when the conversation does not exist or belongs to another user. */
  abstract get(userId: string, id: string): Conversation;
  abstract append(userId: string, id: string, ...messages: ChatMessage[]): Conversation;
}
