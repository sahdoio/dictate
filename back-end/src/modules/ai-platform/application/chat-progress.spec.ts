import { describe, expect, it } from 'vitest';
import { ProgressQueue } from './chat-progress.js';

describe('ProgressQueue', () => {
  it('yields pushed items in order, including those pushed while waiting, then ends on close', async () => {
    const queue = new ProgressQueue<number>();
    queue.push(1);
    const seen: number[] = [];
    const reading = (async () => {
      for await (const n of queue) seen.push(n);
    })();
    await Promise.resolve();
    queue.push(2);
    queue.push(3);
    queue.close();
    queue.push(4);
    await reading;
    expect(seen).toEqual([1, 2, 3]);
  });
});
