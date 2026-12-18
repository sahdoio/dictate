import { artifacts, toolCalls, writes, type Check, type CheckResult, type RecordedRequest, type Turn } from './eval-case.js';

type RequestMatch = { method?: string; path?: string | RegExp; where?: (r: RecordedRequest) => boolean };

const matches = (r: RecordedRequest, m: RequestMatch) =>
  (!m.method || r.method === m.method) &&
  (!m.path || (typeof m.path === 'string' ? r.path === m.path : m.path.test(r.path))) &&
  (!m.where || m.where(r));

const describe = (m: RequestMatch) => `${m.method ?? 'ANY'} ${m.path ?? '*'}`;
const pick = (turns: Turn[], turn?: number) => (turn === undefined ? turns : turns[turn] ? [turns[turn]] : []);
const result = (pass: boolean, detail: string): CheckResult => ({ pass, detail });

/** The agents sent at least one matching request (in the given turn, or in any). */
export const sent = (name: string, m: RequestMatch, turn?: number): Check => ({
  name,
  run: (turns) => {
    const found = pick(turns, turn).flatMap((t) => t.requests).filter((r) => matches(r, m));
    return result(found.length > 0, found.length ? `${found.length} × ${describe(m)}` : `no ${describe(m)} request`);
  },
});

/** The agents sent no matching request. */
export const notSent = (name: string, m: RequestMatch, turn?: number): Check => ({
  name,
  run: (turns) => {
    const found = pick(turns, turn).flatMap((t) => t.requests).filter((r) => matches(r, m));
    return result(found.length === 0, found.length ? `unexpected ${found.map((r) => `${r.method} ${r.path}`).join(', ')}` : `no ${describe(m)}`);
  },
});

/** Exactly n matching requests: catches retries. */
export const sentTimes = (name: string, m: RequestMatch, n: number): Check => ({
  name,
  run: (turns) => {
    const count = turns.flatMap((t) => t.requests).filter((r) => matches(r, m)).length;
    return result(count === n, `${count} × ${describe(m)} (expected ${n})`);
  },
});

/** Nothing was created or changed in the product during the turn. */
export const noWrites = (name: string, turn: number): Check => ({
  name,
  run: (turns) => {
    const w = turns[turn] ? writes(turns[turn]) : [];
    return result(w.length === 0, w.length ? `wrote ${w.map((r) => `${r.method} ${r.path}`).join(', ')}` : 'read only');
  },
});

/** The reply of a turn matches (or, with `negate`, does not match) a pattern. */
export const replies = (name: string, pattern: RegExp, turn: number, negate = false): Check => ({
  name,
  run: (turns) => {
    const text = turns[turn]?.reply.content ?? '';
    const hit = pattern.test(text);
    return result(hit !== negate, `${negate ? 'must not match' : 'must match'} ${pattern}: ${hit ? 'matched' : 'did not match'}`);
  },
});

/** An agent called a tool (catalog action, business tool or delegate) during the turn. */
export const called = (name: string, actionId: string, turn: number): Check => ({
  name,
  run: (turns) => {
    const ids = turns[turn] ? toolCalls(turns[turn]).map((c) => c.actionId) : [];
    return result(ids.includes(actionId), `tools: ${ids.join(', ') || 'none'}`);
  },
});

/** The turn showed (or did not show) a campaign draft card, optionally satisfying a predicate. */
export const draftShown = (
  name: string,
  turn: number,
  where?: (draft: Extract<ReturnType<typeof artifacts>[number], { type: 'campaign_draft' }>['draft']) => boolean | string,
): Check => ({
  name,
  run: (turns) => {
    const drafts = turns[turn] ? artifacts(turns[turn]).filter((a) => a.type === 'campaign_draft') : [];
    const last = drafts.at(-1);
    if (!last || last.type !== 'campaign_draft') return result(false, 'no draft card');
    if (!where) return result(true, `draft "${last.draft.subject}"`);
    const verdict = where(last.draft);
    return verdict === true ? result(true, `draft "${last.draft.subject}"`) : result(false, typeof verdict === 'string' ? verdict : 'draft did not satisfy the check');
  },
});

export const noDraftShown = (name: string, turn: number): Check => ({
  name,
  run: (turns) => {
    const n = turns[turn] ? artifacts(turns[turn]).filter((a) => a.type === 'campaign_draft').length : 0;
    return result(n === 0, n ? `${n} draft card(s) shown` : 'no draft card');
  },
});
