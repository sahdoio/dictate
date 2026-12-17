/** Values shared between replay cases of one run, e.g. the ID of a list created by an earlier case. */
export type ReplayContext = Record<string, string | number>;

/** Deterministic public read used to verify a replayed action without the model. */
export type ReplayRead = (actionId: string, args: Record<string, unknown>) => Promise<{ ok: boolean; data: unknown; message?: string }>;

export type ReplayVerdict = { ok: boolean; detail: string };

/**
 * One catalog action replayed by a fresh agent: a new conversation receives the prompt in plain
 * language, and the action counts as reproduced only when the agent called it successfully and the
 * optional independent check agrees.
 */
export type ReplayCase = {
  actionId: string;
  /** Request sent to the fresh agent. `{key}` placeholders are filled from the run context. */
  prompt: string;
  /** Context keys the prompt or the check needs; the case is skipped when one is missing. */
  needs?: string[];
  /** Saves values from the action's (redacted) output for later cases, e.g. a created ID. */
  capture?: (output: unknown, ctx: ReplayContext) => void;
  /** Independent check through public reads. It may also store values in the context. */
  verify?: (read: ReplayRead, ctx: ReplayContext, output: unknown) => Promise<ReplayVerdict>;
  /** When set, the case is not replayed and the reason is reported. */
  skip?: string;
};
