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
