export type ToolCallRecord = {
  actionId: string;
  status: 'success' | 'error';
  input: Record<string, unknown>;
  summary: string;
  error?: string;
};

export type ChatMessage = {
  /** Set by the repository when the message is stored. */
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolCallRecord[];
  createdAt: string;
};

export type Conversation = { id: string; userId: string; createdAt: string; messages: ChatMessage[] };

/** One line of the conversation history: the first user message is its title. */
export type ConversationSummary = { id: string; title: string; updatedAt: string };
