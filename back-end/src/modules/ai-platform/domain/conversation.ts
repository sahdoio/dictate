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

export abstract class ConversationRepository {
  abstract create(userId: string): Conversation;
  /** Throws when the conversation does not exist or belongs to another user. */
  abstract get(userId: string, id: string): Conversation;
  abstract append(userId: string, id: string, ...messages: ChatMessage[]): Conversation;
}
