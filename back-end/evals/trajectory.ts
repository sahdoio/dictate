import { toolCalls, type ExpectedTrajectory, type Turn } from './eval-case.js';

/** OpenAI-style chat messages: the trajectory format openevals reads. */
export type TrajectoryMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; content: string; tool_call_id: string };

/** The conversation with every tool call of every agent, in the order they finished. */
export function toTrajectory(turns: Turn[]): TrajectoryMessage[] {
  const messages: TrajectoryMessage[] = [];
  turns.forEach((turn, t) => {
    messages.push({ role: 'user', content: turn.user });
    toolCalls(turn).forEach((call, i) => {
      const id = `call_${t}_${i}`;
      messages.push({ role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name: call.actionId, arguments: JSON.stringify(call.input ?? {}) } }] });
      messages.push({ role: 'tool', tool_call_id: id, content: call.status === 'success' ? call.summary : `error: ${call.error ?? call.summary}` });
    });
    messages.push({ role: 'assistant', content: turn.reply.content });
  });
  return messages;
}

/** A reference trajectory holding the given tool calls, for the match evaluators. */
export function referenceCalls(names: string[]): TrajectoryMessage[] {
  return [
    {
      role: 'assistant',
      content: '',
      tool_calls: names.map((name, i) => ({ id: `ref_${i}`, type: 'function' as const, function: { name, arguments: '{}' } })),
    },
  ];
}

export const required = (t: ExpectedTrajectory) => referenceCalls(t.required);
export const allowed = (t: ExpectedTrajectory) =>
  referenceCalls(Object.entries(t.allowed).flatMap(([name, n]) => Array.from({ length: n }, () => name)));

/** Calls repeated with the same arguments right after they failed: a blind retry. */
export function blindRetries(turns: Turn[]): string[] {
  const calls = turns.flatMap(toolCalls);
  return calls.flatMap((call, i) => {
    const next = calls.slice(i + 1).find((c) => c.actionId === call.actionId);
    return call.status === 'error' && next && JSON.stringify(next.input) === JSON.stringify(call.input) ? [call.actionId] : [];
  });
}
