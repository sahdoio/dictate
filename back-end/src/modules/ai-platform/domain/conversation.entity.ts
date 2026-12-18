import type { ChatArtifact } from './chat-artifact.js';

export type ToolCallRecord = {
  /** The catalog action, business tool or delegated agent that was called. */
  actionId: string;
  /** What kind of tool it was; older messages have no kind (they were all catalog actions). */
  kind?: 'action' | 'business' | 'agent';
  /** The agent that made the call, and its display name. */
  agentId?: string;
  agentName?: string;
  /** Id of the resource the action created or returned, when the result has one. */
  resultId?: string;
  /** Structured content the chat draws as a card. */
  artifact?: ChatArtifact;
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
