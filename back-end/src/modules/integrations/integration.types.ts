import type { CatalogAction } from './catalog/catalog.schema.js';

export type AuthMethod = {
  type: 'api_key' | 'oauth' | 'mcp';
  label: string;
  implemented: boolean;
  instructions: string;
  docsUrl: string;
};

export type OpenApiSource = {
  url: string;
  /** Include operations with any of these tags. */
  tags?: string[];
  /** Include these operations regardless of tags. */
  operationIds?: string[];
};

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

export type AccountInfo = { email?: string; companyName?: string };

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
  };
  privateActions: PrivateActionDefinition[];
  /** Chat suggestions shown after connecting. */
  suggestions: string[];
}
