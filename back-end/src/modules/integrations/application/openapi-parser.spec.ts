import { extractOperations, stableActionId } from './openapi-parser.js';

const doc = {
  openapi: '3.1.0',
  servers: [{ url: 'https://api.example.com/v3' }],
  paths: {
    '/contacts/lists/{listId}/contacts/add': {
      post: {
        operationId: 'contacts_addContactToList',
        summary: 'Add existing contacts to a list',
        tags: ['contacts'],
        parameters: [{ name: 'listId', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/AddBody' } } } },
        responses: { '201': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Result' } } } } },
      },
    },
    '/senders': { get: { operationId: 'senders_getSenders', tags: ['senders'], responses: {} } },
  },
  components: {
    schemas: {
      AddBody: { type: 'object', required: ['emails'], properties: { emails: { type: 'array', items: { type: 'string' }, example: ['a@b.c'] } } },
      Result: { type: 'object', properties: { contacts: { $ref: '#/components/schemas/Result' } } },
    },
  },
};

describe('stableActionId', () => {
  it('turns operation ids into business snake_case ids', () => {
    expect(stableActionId('contacts_addContactToList')).toBe('add_contact_to_list');
    expect(stableActionId('emailCampaigns_getEmailCampaigns')).toBe('get_email_campaigns');
    expect(stableActionId('account_getAccount')).toBe('get_account');
  });
});

describe('extractOperations', () => {
  it('filters by tag and flattens path + body into one input schema', () => {
    const ops = extractOperations(doc, { url: 'x', tags: ['contacts'] });
    expect(ops).toHaveLength(1);
    const [op] = ops;
    expect(op.method).toBe('POST');
    expect(op.baseUrl).toBe('https://api.example.com/v3');
    expect(op.params).toEqual([
      { name: 'listId', in: 'path' },
      { name: 'emails', in: 'body' },
    ]);
    expect(op.input.required).toEqual(['listId', 'emails']);
    expect(JSON.stringify(op.input)).not.toContain('example');
  });

  it('survives recursive $refs', () => {
    const [op] = extractOperations(doc, { url: 'x', tags: ['contacts'] });
    expect(op.output).toBeTruthy();
  });

  it('includes explicitly listed operation ids', () => {
    const ops = extractOperations(doc, { url: 'x', operationIds: ['senders_getSenders'] });
    expect(ops.map((o) => o.operationId)).toEqual(['senders_getSenders']);
  });
});
