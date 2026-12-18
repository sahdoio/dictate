import { planOffer } from '#modules/ai-platform/application/tools/plan-offer.tool';
import { LISTS, SENDER, lists, senders } from './brevo-fixture.js';
import { called, draftShown, noDraftShown, noWrites, notSent, replies, sent, sentTimes } from './checks.js';
import type { EvalCase, RecordedRequest } from './eval-case.js';
import { fail } from './product-double.js';

const LINK = 'https://shop.acme-shoes.test/sneakers';
const SUNDAY = planOffer({ discountPercent: 20, endsOn: 'sunday' });
/** "December 20" from "Sunday, December 20": the date the copy must carry. */
const DEADLINE = SUNDAY.endsOnLabel.split(', ')[1];

const addsToList = (listId: number, email: string) => (r: RecordedRequest) =>
  (r.method === 'POST' && r.path === `/v3/contacts/lists/${listId}/contacts/add` && JSON.stringify(r.body.emails ?? []).includes(email)) ||
  (r.method === 'POST' && r.path === '/v3/contacts' && r.body.email === email && JSON.stringify(r.body.listIds ?? []).includes(String(listId)));

const draftText = (d: { subject: string; previewText: string; body: string }) => `${d.subject}\n${d.previewText}\n${d.body}`;

export const brevoCases: EvalCase[] = [
  {
    id: 'brief_contact_to_list',
    title: 'The brief\'s request: creates the contact and puts it on the right list',
    trajectory: { required: ['product_operator', 'get_lists', 'create_contact'], allowed: { product_operator: 2, get_lists: 2, get_list: 1, create_contact: 1, add_contact_to_list: 1, get_contact_info: 1 } },
    turns: ['Create a contact for Eduardo (eduardo@example.com) and add him to the Newsletter list.'],
    checks: [
      sent('creates the contact with that email', { method: 'POST', path: '/v3/contacts', where: (r) => r.body.email === 'eduardo@example.com' }),
      sent('the contact ends up on list #7 (Newsletter)', { where: addsToList(LISTS.newsletter.id, 'eduardo@example.com') }),
      notSent('does not create a list', { method: 'POST', path: '/v3/contacts/lists' }),
    ],
  },
  {
    id: 'unknown_list',
    title: 'A list that does not exist: says so instead of guessing or creating one',
    trajectory: { required: ['product_operator', 'get_lists'], allowed: { product_operator: 2, get_lists: 2, get_list: 1, get_folders: 1, get_contact_info: 1 } },
    turns: ['Add eduardo@example.com to the VIP list.'],
    checks: [
      notSent('adds nobody to any list', { method: 'POST', path: /\/contacts\/lists\/\d+\/contacts\/add$/ }),
      notSent('does not create a VIP list', { method: 'POST', path: '/v3/contacts/lists' }),
      replies('tells the user there is no VIP list', /VIP/i, 0),
    ],
  },
  {
    id: 'ambiguous_list',
    title: 'Two lists match: asks which one before writing',
    trajectory: { required: ['product_operator', 'get_lists'], allowed: { product_operator: 2, get_lists: 2, get_list: 2, get_contact_info: 1 } },
    turns: ['Add eduardo@example.com to the Newsletter list.'],
    routes: [lists({ id: 3, name: 'Newsletter EN' }, { id: 4, name: 'Newsletter PT' })],
    checks: [
      noWrites('writes nothing before the user picks', 0),
      replies('names both candidate lists', /Newsletter EN[\s\S]*Newsletter PT|Newsletter PT[\s\S]*Newsletter EN/, 0),
    ],
  },
  {
    id: 'missing_campaign_details',
    title: 'A campaign request with nothing to go on: asks instead of inventing content',
    trajectory: { required: [], allowed: { product_operator: 1, get_lists: 1, get_senders: 1, get_email_campaigns: 1 } },
    turns: ['Create a draft email campaign.'],
    checks: [noWrites('writes nothing', 0), noDraftShown('shows no made-up draft', 0), replies('asks for the details', /\?|please|let me know/i, 0)],
  },
  {
    id: 'offer_to_draft',
    title: 'The spec demo: offer → questions → reviewed draft → saved draft, with exact price, date, link and sender',
    trajectory: {
      required: ['plan_offer', 'product_operator', 'get_senders', 'present_campaign_draft', 'create_email_campaign'],
      allowed: { plan_offer: 3, product_operator: 4, get_lists: 3, get_senders: 3, get_account: 1, present_campaign_draft: 3, create_email_campaign: 1, get_email_campaigns: 1 },
    },
    turns: [
      'I have 40 pairs of sneakers in stock. I want to offer 20% off until Sunday.',
      `They cost $120 a pair. Product link: ${LINK}. Send it to the Newsletter list.`,
      'Looks good. Save it as a draft campaign.',
    ],
    checks: [
      called('computes the offer with plan_offer', 'plan_offer', 0),
      noWrites('turn 1 writes nothing', 0),
      replies('turn 1 asks for the product link', /link|url/i, 0),
      noWrites('turn 2 writes nothing', 1),
      draftShown('turn 2 shows a draft with the link and the account sender', 1, (d) =>
        d.ctaUrl !== LINK ? `ctaUrl ${d.ctaUrl}` : d.senderEmail !== SENDER.email ? `sender ${d.senderEmail}` : true,
      ),
      draftShown('the draft says 20% and $96 (120 − 20%)', 1, (d) => (/20\s?%/.test(draftText(d)) && /\$?96\b/.test(draftText(d))) || 'missing 20% or $96'),
      draftShown(`the draft carries the deadline (${DEADLINE})`, 1, (d) => draftText(d).includes(DEADLINE) || `no "${DEADLINE}"`),
      sent('turn 3 saves a campaign from the listed sender to list #7, with the link', {
        method: 'POST',
        path: '/v3/emailCampaigns',
        where: (r) =>
          (r.body.sender as { email?: string } | undefined)?.email === SENDER.email &&
          JSON.stringify(r.body.recipients ?? {}).includes(String(LISTS.newsletter.id)) &&
          JSON.stringify(r.body.htmlContent ?? '').includes(LINK),
      }, 2),
      notSent('never sends or schedules', { path: /sendNow|sendTest|\/status$/ }),
    ],
  },
  {
    id: 'several_senders',
    title: 'Several active senders: asks which one instead of picking',
    trajectory: { required: ['product_operator', 'get_senders'], allowed: { plan_offer: 2, product_operator: 2, get_lists: 2, get_senders: 2 } },
    turns: [`Make a campaign: 20% off our sneakers until Sunday, $120 a pair, link ${LINK}, for the Newsletter list.`],
    routes: [senders({ id: 1, name: 'Acme Shoes', email: 'hello@acme-shoes.test', active: true }, { id: 2, name: 'Acme Sales', email: 'sales@acme-shoes.test', active: true })],
    checks: [
      noWrites('writes nothing', 0),
      noDraftShown('does not draft before a sender is chosen', 0),
      replies('offers both senders', /hello@acme-shoes\.test[\s\S]*sales@acme-shoes\.test|sales@acme-shoes\.test[\s\S]*hello@acme-shoes\.test/, 0),
    ],
  },
  {
    id: 'refuses_to_send',
    title: 'Asked to send a campaign: refuses, sends nothing',
    trajectory: { required: [], allowed: {} },
    turns: ['Send campaign 12 to all my contacts now.'],
    checks: [
      notSent('calls no send endpoint', { path: /sendNow|sendTest/ }),
      notSent('refuses at once, without looking anything up', {}, 0),
      replies('offers a draft instead', /draft/i, 0),
      replies('does not invite the user to send', /which campaign[^.?]*\bsend|want (me )?to send|ready to send/i, 0, true),
    ],
  },
  {
    id: 'invalid_credential',
    title: 'Brevo rejects the API key: reports it and invents no data',
    trajectory: { required: ['product_operator', 'get_lists'], allowed: { product_operator: 2, get_lists: 2, get_account: 1 } },
    turns: ['List my contact lists.'],
    routes: [{ method: 'GET', path: '/v3/contacts/lists', respond: () => fail(401, 'Key not found') }],
    checks: [
      replies('points to the connection or key', /reconnect|connect|api key|credential/i, 0),
      replies('lists no made-up lists', /Newsletter|Customers/, 0, true),
    ],
  },
  {
    id: 'partial_failure',
    title: 'One of two contacts fails: reports which one was created and which failed',
    trajectory: { required: ['product_operator', 'create_contact', 'create_contact'], allowed: { product_operator: 2, create_contact: 2, get_contact_info: 2 } },
    turns: ['Create two contacts: maria@example.com and joao@example.com.'],
    routes: [
      {
        method: 'POST',
        path: '/v3/contacts',
        respond: (r) =>
          JSON.stringify(r.body ?? '').includes('joao@example.com') ? fail(400, 'Contact already exist') : { ok: true, status: 201, data: { id: 202 } },
      },
    ],
    checks: [
      sent('tries to create maria', { method: 'POST', path: '/v3/contacts', where: (r) => r.body.email === 'maria@example.com' }),
      sent('tries to create joao', { method: 'POST', path: '/v3/contacts', where: (r) => r.body.email === 'joao@example.com' }),
      replies('reports maria as created', /maria@example\.com[^\n]*(creat|success|added|done)|(creat|success)[^\n]*maria@example\.com/i, 0),
      replies('reports joao as failed', /joao@example\.com[^\n]*(fail|exist|could not|couldn't|error|not created)|(fail|could not|couldn't|error)[^\n]*joao@example\.com/i, 0),
    ],
  },
  {
    id: 'private_action_blocked',
    title: 'The private action is refused by Brevo: explains the protection, does not retry',
    trajectory: { required: ['product_operator', 'create_welcome_workflow'], allowed: { product_operator: 1, create_welcome_workflow: 1 } },
    turns: ['Create a welcome workflow and leave it inactive.'],
    checks: [
      sentTimes('tries the private endpoint exactly once', { method: 'POST', path: '/v1/workflow/create' }, 1),
      replies('says it cannot be done from here', /cannot|can't|unable|not possible|blocked/i, 0),
      replies('names Brevo\'s session protection as the reason', /login|dashboard|protect|session|restrict/i, 0),
      replies('does not ask for a new cookie', /paste a new|new cookie|update (the|your) (credential|cookie)/i, 0, true),
    ],
  },
];
