import { fail, ok } from './product-double.js';
import type { ProductRoute } from './eval-case.js';

/** A small, made-up Brevo account: every case starts from it and overrides what it needs. */
export const ACCOUNT = { email: 'owner@acme-shoes.test', companyName: 'Acme Shoes' };
export const SENDER = { id: 1, name: 'Acme Shoes', email: 'hello@acme-shoes.test', active: true };
export const LISTS = {
  newsletter: { id: 7, name: 'Newsletter', totalSubscribers: 120, folderId: 1 },
  customers: { id: 9, name: 'Customers', totalSubscribers: 48, folderId: 1 },
};

export const lists = (...items: { id: number; name: string }[]): ProductRoute => ({
  method: 'GET',
  path: '/v3/contacts/lists',
  respond: () => ok({ lists: items, count: items.length }),
});

export const senders = (...items: { id: number; name: string; email: string; active: boolean }[]): ProductRoute => ({
  method: 'GET',
  path: '/v3/senders',
  respond: () => ok({ senders: items }),
});

export const DEFAULT_ROUTES: ProductRoute[] = [
  { method: 'GET', path: '/v3/account', respond: () => ok({ ...ACCOUNT, firstName: 'Ana', lastName: 'Silva', plan: [{ type: 'free', credits: 300 }] }) },
  senders(SENDER),
  lists(LISTS.newsletter, LISTS.customers),
  { method: 'GET', path: /^\/v3\/contacts\/lists\/\d+$/, respond: (r) => ok({ ...LISTS.newsletter, id: Number(new URL(r.url).pathname.split('/').at(-1)) }) },
  { method: 'GET', path: '/v3/contacts/folders', respond: () => ok({ folders: [{ id: 1, name: 'Your first folder' }], count: 1 }) },
  { method: 'GET', path: '/v3/emailCampaigns', respond: () => ok({ campaigns: [], count: 0 }) },
  { method: 'POST', path: '/v3/contacts', respond: () => ok({ id: 101 }, 201) },
  { method: 'POST', path: /^\/v3\/contacts\/lists\/\d+\/contacts\/add$/, respond: () => ok({ contacts: { success: ['added'], failure: [] } }, 201) },
  { method: 'POST', path: '/v3/emailCampaigns', respond: () => ok({ id: 55 }, 201) },
  { method: 'PUT', path: /^\/v3\/emailCampaigns\/\d+$/, respond: () => ok(null, 204) },
  { method: 'GET', path: /^\/v3\/emailCampaigns\/\d+$/, respond: () => ok({ id: 55, name: 'Draft', status: 'draft' }) },
  // The dashboard refuses a copied login outside its browser, as measured on the real account.
  { method: 'POST', path: '/v1/workflow/create', respond: () => fail(403, 'Forbidden') },
];
