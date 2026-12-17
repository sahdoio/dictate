import { InvalidCredentialError } from '#modules/integrations/domain/errors.js';
import type { AccountInfo } from '#modules/integrations/domain/account-info.js';
import type { IntegrationDefinition } from '#modules/integrations/domain/integration-definition.js';
import { brevoPrivateActions } from './brevo.private-actions.js';

const API_BASE_URL = 'https://api.brevo.com/v3';
const OPENAPI_BASE = 'https://developers.brevo.com/openapi';

export const brevoIntegration: IntegrationDefinition = {
  id: 'brevo',
  name: 'Brevo',
  domains: ['brevo.com', 'app.brevo.com', 'my.brevo.com', 'sendinblue.com'],
  apiBaseUrl: API_BASE_URL,
  apiKeyHeader: 'api-key',
  authMethods: [
    {
      type: 'api_key',
      label: 'API key',
      implemented: true,
      instructions:
        'In Brevo, open your profile menu → SMTP & API → API keys, click "Generate a new API key", give it a name and paste the key here. Dictate keeps it on the server only.',
      docsUrl: 'https://developers.brevo.com/docs/authentication-schemes',
    },
    {
      type: 'oauth',
      label: 'OAuth 2.0',
      implemented: false,
      instructions:
        'Brevo supports OAuth 2.0 for partner apps. It requires registering Dictate as an OAuth client with Brevo, so it is not available in this MVP.',
      docsUrl: 'https://developers.brevo.com/docs/authentication-schemes',
    },
    {
      type: 'mcp',
      label: 'Official MCP server',
      implemented: false,
      instructions:
        "Brevo's official MCP server exposes the same capabilities as tools and uses an MCP key. Planned as a second execution path.",
      docsUrl: 'https://developers.brevo.com/docs/mcp-protocol',
    },
  ],

  async validateApiKey(apiKey: string): Promise<AccountInfo> {
    const res = await fetch(`${API_BASE_URL}/account`, {
      headers: { 'api-key': apiKey, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401 || res.status === 403) {
      throw new InvalidCredentialError('Brevo rejected this API key. Check that it was copied entirely and is still active.');
    }
    if (!res.ok) throw new Error(`Brevo returned ${res.status} while validating the key.`);
    const body = (await res.json()) as { email?: string; companyName?: string };
    return { email: body.email, companyName: body.companyName };
  },

  discovery: {
    openapi: [
      { url: `${OPENAPI_BASE}/contact-management.json`, tags: ['contacts'] },
      { url: `${OPENAPI_BASE}/marketing-campaigns.json`, tags: ['emailCampaigns'] },
      { url: `${OPENAPI_BASE}/automation.json`, tags: ['automation'] },
      { url: `${OPENAPI_BASE}/accounts-and-settings.json`, operationIds: ['account_getAccount', 'senders_getSenders'] },
    ],
    blockedOperations: {
      emailCampaigns_updateCampaignStatus: 'Changing a campaign status to "queued" schedules a send, which the MVP does not allow.',
      contacts_importContacts: 'Bulk imports are not exposed in the MVP.',
    },
  },

  privateActions: brevoPrivateActions,

  suggestions: ['Create a contact', 'Create a draft campaign', 'List my campaigns', 'Create a welcome workflow and leave it inactive'],
};
