import { InvalidCredentialError } from '#modules/integrations/domain/errors';
import type { AccountInfo } from '#modules/integrations/domain/account-info';
import type { IntegrationDefinition } from '#modules/integrations/domain/integration-definition';
import { brevoReplayCases } from './brevo.replay-cases.js';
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
      contacts_createDoiContact: 'Sends a double opt-in confirmation email (outbound), which the MVP does not allow.',
    },
    // Brevo's published contact-management.json describes this body as a oneOf of three
    // "Reference to ContactsAddContactToListRequest0/1/2" placeholders whose schemas are missing.
    inputOverrides: {
      contacts_addContactToList: {
        input: {
          type: 'object',
          properties: {
            listId: { type: 'integer', description: 'ID of the list' },
            emails: {
              type: 'array',
              items: { type: 'string', format: 'email' },
              maxItems: 150,
              description: 'Emails of existing contacts to add. Use exactly one of emails, ids or extIds.',
            },
            ids: { type: 'array', items: { type: 'integer' }, maxItems: 150, description: 'IDs of existing contacts to add.' },
            extIds: { type: 'array', items: { type: 'string' }, maxItems: 150, description: 'EXT_ID attributes of existing contacts to add.' },
          },
          required: ['listId'],
          additionalProperties: false,
        },
        params: [
          { name: 'listId', in: 'path' },
          { name: 'emails', in: 'body' },
          { name: 'ids', in: 'body' },
          { name: 'extIds', in: 'body' },
        ],
        source: 'https://developers.brevo.com/reference/add-contact-to-list',
      },
    },
  },

  privateActions: brevoPrivateActions,
  privateAccess: {
    credentialName: 'Cookie',
    openUrl: 'https://app.brevo.com/automation/automations',
    requestHost: 'workflow-apis.brevo.com',
    requestFilter: 'workflow/listing',
    why: "Creating automations is only possible in Brevo's dashboard, not in its public API. Dictate calls the same endpoint the dashboard calls, signed in as you, so it needs the cookie your browser sends to Brevo.",
    revoke: 'Sign out of Brevo. The copied cookie stops working right away.',
    expiry: 'The cookie expires when your Brevo login does. Known limit: in our tests Brevo refused a freshly copied cookie outside the browser it came from (HTTP 403) and then signed that browser out, so the private action may not run from Dictate.',
  },

  replayCases: brevoReplayCases,

  savedCampaign: { actionId: 'create_email_campaign', openUrl: 'https://app.brevo.com/marketing-campaign' },
  suggestions: ['Create a contact', 'Create a draft campaign', 'List my campaigns', 'Create a welcome workflow and leave it inactive'],
};
