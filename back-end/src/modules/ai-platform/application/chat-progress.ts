import type { AgentActivity } from './ports/agent-runner.port.js';
import type { ChatMessage, ToolCallRecord } from '#modules/ai-platform/domain/conversation.entity';

/** What the chat shows while a turn runs: which agent is working, and each step as it finishes. */
export type ChatProgress = ({ type: 'agent' } & AgentActivity) | { type: 'step'; call: ToolCallRecord };

/** One line of the streamed answer: progress, then the stored assistant message last. */
export type ChatStreamEvent = ChatProgress | { type: 'message'; message: ChatMessage };

/** Turns pushed values into an async iterable, so callbacks can feed a streamed response. */
export class ProgressQueue<T> implements AsyncIterable<T> {
  private readonly items: T[] = [];
  private waiting: ((result: IteratorResult<T>) => void) | null = null;
  private closed = false;

  push(item: T) {
    if (this.closed) return;
    if (this.waiting) {
      this.waiting({ value: item, done: false });
      this.waiting = null;
    } else {
      this.items.push(item);
    }
  }

  close() {
    this.closed = true;
    this.waiting?.({ value: undefined, done: true });
    this.waiting = null;
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        if (this.items.length) return Promise.resolve({ value: this.items.shift()!, done: false });
        if (this.closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => (this.waiting = resolve));
      },
    };
  }
}
