import type { CatalogAction } from './catalog-action.entity.js';

/** Post-execution check that confirms a private action through a public read. */
export type IndependentCheck = {
  /** Public catalog action used to read the result back. */
  readActionId: string;
  /** Builds the read arguments from the private action's response. */
  buildReadArgs: (response: unknown) => Record<string, unknown> | null;
  /** Returns a verdict from the read response. */
  assert: (readResponse: unknown) => { ok: boolean; detail: string };
};

export type PrivateActionDefinition = {
  action: CatalogAction;
  /** HTTP header that carries the private-access credential, e.g. "Cookie" or "Authorization". */
  credentialHeader: string;
  /** Optional prefix for the header value, e.g. "Bearer ". */
  credentialPrefix?: string;
  check?: IndependentCheck;
};
