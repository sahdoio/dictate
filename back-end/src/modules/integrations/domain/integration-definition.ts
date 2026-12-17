import type { AccountInfo } from './account-info.js';
import type { PrivateActionDefinition } from './private-action-definition.js';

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
  };
  privateActions: PrivateActionDefinition[];
  /** Chat suggestions shown after connecting. */
  suggestions: string[];
}
