import type { AccountInfo } from './account-info.js';
import type { PrivateActionDefinition } from './private-action-definition.js';
import type { ReplayCase } from './replay-case.js';

export type AuthMethod = {
  type: 'api_key' | 'oauth' | 'mcp';
  label: string;
  implemented: boolean;
  instructions: string;
  docsUrl: string;
};

/**
 * Hand-written input for an operation whose published schema is incomplete (for example a body
 * that only points to schemas missing from the document). Written from the product's reference.
 */
export type InputOverride = {
  input: Record<string, unknown>;
  params: { name: string; in: 'path' | 'query' | 'body' }[];
  /** Where the schema was taken from, shown as a source of the action. */
  source: string;
};

/**
 * How a user obtains the credential for private actions, shown step by step on the Connect screen.
 * Only product facts live here; how to open each browser's developer tools is generic UI copy.
 */
export type PrivateAccessGuide = {
  /** What the user copies, e.g. "Cookie". It is also the request header the executor sets. */
  credentialName: string;
  /** Page to open while signed in to the product. */
  openUrl: string;
  /** Host of the requests that carry the credential. */
  requestHost: string;
  /** Text to type in the Network filter to find one such request after opening openUrl. */
  requestFilter: string;
  /** Why the credential is needed, in one sentence. */
  why: string;
  /** How the user revokes it in the product. */
  revoke: string;
  /** When the user has to paste a new one. */
  expiry: string;
};

export type OpenApiSource = {
  url: string;
  /** Include operations with any of these tags. */
  tags?: string[];
  /** Include these operations regardless of tags. */
  operationIds?: string[];
};

/** Everything Dictate needs to know about one supported product. */
export interface IntegrationDefinition {
  id: string;
  name: string;
  domains: string[];
  authMethods: AuthMethod[];
  apiBaseUrl: string;
  /** Header used to send the API key. */
  apiKeyHeader: string;
  /** Cheap read-only call that validates an API key. */
  validateApiKey(apiKey: string): Promise<AccountInfo>;
  discovery: {
    openapi: OpenApiSource[];
    /** Operations that must stay disabled, with the reason shown in the catalog. */
    blockedOperations?: Record<string, string>;
    /** Inputs written by hand, by operationId, where the published schema is incomplete. */
    inputOverrides?: Record<string, InputOverride>;
  };
  privateActions: PrivateActionDefinition[];
  /** Step-by-step instructions for the private-actions credential. Required when privateActions is not empty. */
  privateAccess?: PrivateAccessGuide;
  /**
   * The catalog action that saves a campaign as a draft, and the product page where saved
   * campaigns are listed. The chat shows a confirmation card when the action succeeds.
   */
  savedCampaign?: { actionId: string; openUrl: string };
  /** Chat suggestions shown after connecting. */
  suggestions: string[];
  /** Requests a fresh agent replays to prove catalog actions work end to end (`make replay`). */
  replayCases?: ReplayCase[];
}
