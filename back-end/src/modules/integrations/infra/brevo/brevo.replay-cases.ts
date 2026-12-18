import type { ReplayCase, ReplayContext, ReplayRead } from '#modules/integrations/domain/replay-case';

/**
 * Brevo actions replayed by a fresh agent (`make replay`). Each case runs in a new conversation, in
 * this order, so later cases can use what earlier ones created (a folder, a list, a contact, a draft
 * campaign). Every object the replay creates is named after the run tag, e.g. `dictate-replay-…`.
 * Nothing is sent: campaigns stay drafts.
 */

type Json = Record<string, unknown>;

const idOf = (output: unknown): number | undefined => {
  const id = (output as Json | null)?.id;
  return typeof id === 'number' ? id : typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : undefined;
};

const saveId = (key: string) => (output: unknown, ctx: ReplayContext) => {
  const id = idOf(output);
  if (id !== undefined) ctx[key] = id;
};

const ok = (detail: string) => ({ ok: true, detail });
const fail = (detail: string) => ({ ok: false, detail });

/** Reads a resource and checks one field, e.g. the new name of a renamed list. */
const expectField =
  (actionId: string, args: (ctx: ReplayContext) => Json, field: string, expected: (ctx: ReplayContext) => unknown) =>
  async (read: ReplayRead, ctx: ReplayContext) => {
    const res = await read(actionId, args(ctx));
    if (!res.ok) return fail(`${actionId} failed: ${res.message}`);
    const actual = (res.data as Json | null)?.[field];
    return actual === expected(ctx)
      ? ok(`${actionId} shows ${field} = ${JSON.stringify(actual)}`)
      : fail(`${actionId} shows ${field} = ${JSON.stringify(actual)}, expected ${JSON.stringify(expected(ctx))}`);
  };

/** Reads a resource and checks that it exists. */
const expectExists = (actionId: string, args: (ctx: ReplayContext) => Json) => async (read: ReplayRead, ctx: ReplayContext) => {
  const res = await read(actionId, args(ctx));
  return res.ok ? ok(`${actionId} found it`) : fail(`${actionId} failed: ${res.message}`);
};

export const brevoReplayCases: ReplayCase[] = [
  // ---- account
  {
    actionId: 'get_account',
    prompt: 'Show my Brevo account details.',
    verify: async (read, ctx) => {
      const res = await read('get_account', {});
      const email = (res.data as Json | null)?.email;
      if (typeof email === 'string') ctx.accountEmail = email;
      return res.ok ? ok('get_account answered') : fail(`get_account failed: ${res.message}`);
    },
  },

  {
    actionId: 'get_senders',
    prompt: 'List the senders of my Brevo account and say which ones are active.',
    verify: async (read) => {
      const res = await read('get_senders', {});
      const senders = (res.data as Json | null)?.senders;
      return res.ok && Array.isArray(senders) ? ok(`get_senders listed ${senders.length} sender(s)`) : fail(`get_senders failed: ${res.ok ? 'no senders array' : res.message}`);
    },
  },

  // ---- folders
  { actionId: 'get_folders', prompt: 'List my contact folders.' },
  {
    actionId: 'create_folder',
    prompt: 'Create a contact folder named "{tag}-folder".',
    capture: saveId('folderId'),
    verify: expectField('get_folder', (c) => ({ folderId: c.folderId }), 'name', (c) => `${c.tag}-folder`),
  },
  { actionId: 'get_folder', prompt: 'Show the details of contact folder #{folderId}.', needs: ['folderId'] },
  {
    actionId: 'update_folder',
    prompt: 'Rename contact folder #{folderId} to "{tag}-folder-renamed".',
    needs: ['folderId'],
    verify: expectField('get_folder', (c) => ({ folderId: c.folderId }), 'name', (c) => `${c.tag}-folder-renamed`),
  },

  // ---- lists
  {
    actionId: 'create_list',
    prompt: 'Create a contact list named "{tag}-list" in contact folder #{folderId}.',
    needs: ['folderId'],
    capture: saveId('listId'),
    verify: expectField('get_list', (c) => ({ listId: c.listId }), 'name', (c) => `${c.tag}-list`),
  },
  { actionId: 'get_lists', prompt: 'List my contact lists.' },
  { actionId: 'get_list', prompt: 'Show the details of contact list #{listId}.', needs: ['listId'] },
  { actionId: 'get_folder_lists', prompt: 'Which contact lists are in folder #{folderId}?', needs: ['folderId'] },
  {
    actionId: 'update_list',
    prompt: 'Rename contact list #{listId} to "{tag}-list-renamed".',
    needs: ['listId'],
    verify: expectField('get_list', (c) => ({ listId: c.listId }), 'name', (c) => `${c.tag}-list-renamed`),
  },

  // ---- attributes
  { actionId: 'get_attributes', prompt: 'List my contact attributes.' },
  {
    actionId: 'create_attribute',
    prompt:
      'Create a contact attribute in the "category" attribute category, named "{TAG}_TIER", with the options 1 = "Bronze" and 2 = "Silver".',
    verify: async (read, ctx) => {
      const res = await read('get_attributes', {});
      const found = ((res.data as Json | null)?.attributes as Json[] | undefined)?.some((a) => a.name === `${ctx.TAG}_TIER`);
      return found ? ok(`get_attributes lists ${ctx.TAG}_TIER`) : fail(`get_attributes does not list ${ctx.TAG}_TIER`);
    },
  },
  {
    actionId: 'update_attribute',
    prompt: 'In the category contact attribute "{TAG}_TIER", keep option 1 = "Bronze" and rename option 2 to "Gold".',
    verify: async (read, ctx) => {
      const res = await read('get_attributes', {});
      const attr = ((res.data as Json | null)?.attributes as Json[] | undefined)?.find((a) => a.name === `${ctx.TAG}_TIER`);
      const labels = ((attr?.enumeration as Json[] | undefined) ?? []).map((e) => e.label);
      return labels.includes('Gold') ? ok(`${ctx.TAG}_TIER options: ${labels.join(', ')}`) : fail(`${ctx.TAG}_TIER options: ${labels.join(', ') || 'none'}`);
    },
  },

  // ---- contacts
  {
    actionId: 'create_contact',
    prompt: 'Create a contact with the email {email}.',
    capture: saveId('contactId'),
    verify: expectExists('get_contact_info', (c) => ({ identifier: c.email })),
  },
  { actionId: 'get_contact_info', prompt: 'Show the contact {email}.' },
  {
    actionId: 'update_contact',
    prompt: 'Set the FIRSTNAME attribute of the contact {email} to "Replay".',
    verify: async (read, ctx) => {
      const res = await read('get_contact_info', { identifier: ctx.email });
      const first = ((res.data as Json | null)?.attributes as Json | undefined)?.FIRSTNAME;
      return first === 'Replay' ? ok('get_contact_info shows FIRSTNAME = "Replay"') : fail(`FIRSTNAME is ${JSON.stringify(first)}`);
    },
  },
  {
    actionId: 'add_contact_to_list',
    prompt: 'Add the contact {email} to contact list #{listId}.',
    needs: ['listId'],
    verify: async (read, ctx) => {
      const res = await read('get_contact_info', { identifier: ctx.email });
      const lists = ((res.data as Json | null)?.listIds as number[] | undefined) ?? [];
      return lists.includes(Number(ctx.listId)) ? ok(`the contact is in list #${ctx.listId}`) : fail(`the contact's lists are [${lists.join(', ')}]`);
    },
  },
  { actionId: 'get_contacts_from_list', prompt: 'List the contacts in contact list #{listId}.', needs: ['listId'] },
  { actionId: 'get_contacts', prompt: 'List my contacts.' },
  { actionId: 'get_contact_stats', prompt: 'Show the email campaign statistics of the contact {email}.' },
  { actionId: 'get_segments', prompt: 'List my contact segments.' },
  {
    actionId: 'create_doi_contact',
    prompt: '',
    skip: 'Sends a double opt-in confirmation email (outbound) and needs a DOI template.',
  },

  // ---- email campaigns (drafts only)
  { actionId: 'get_email_campaigns', prompt: 'List my email campaigns.' },
  {
    actionId: 'create_email_campaign',
    prompt:
      'Create a draft email campaign named "{tag}-campaign" with the subject "Dictate replay", sender name "Dictate Replay", sender email {accountEmail}, HTML content "<p>Hello from the Dictate replay.</p>" and recipients from contact list #{listId}. Do not send or schedule it.',
    needs: ['accountEmail', 'listId'],
    capture: saveId('campaignId'),
    verify: expectField('get_email_campaign', (c) => ({ campaignId: c.campaignId }), 'status', () => 'draft'),
  },
  { actionId: 'get_email_campaign', prompt: 'Show the details of email campaign #{campaignId}.', needs: ['campaignId'] },
  {
    actionId: 'update_email_campaign',
    prompt: 'Change the subject of email campaign #{campaignId} to "Dictate replay (updated)". Do not send it.',
    needs: ['campaignId'],
    verify: expectField('get_email_campaign', (c) => ({ campaignId: c.campaignId }), 'subject', () => 'Dictate replay (updated)'),
  },
  { actionId: 'get_shared_template_url', prompt: 'Get the shareable preview link of email campaign #{campaignId}.', needs: ['campaignId'] },
  {
    actionId: 'get_ab_test_campaign_result',
    prompt: '',
    skip: 'Needs an A/B test campaign that has been sent; the replay only creates a standard draft.',
  },
  {
    actionId: 'upload_image_to_gallery',
    prompt:
      'Upload the image https://raw.githubusercontent.com/github/explore/main/topics/typescript/typescript.png to my email image gallery with the name "{tag}-image.png" (Brevo needs the file extension in the name).',
  },

  // ---- automation (read only in the public API)
  {
    actionId: 'list_workflows',
    prompt: 'List my automation workflows.',
    verify: async (read, ctx) => {
      const res = await read('list_workflows', { limit: 1 });
      if (!res.ok) return fail(`list_workflows failed: ${res.message}`);
      const data = res.data as Json | Json[] | null;
      const first = (Array.isArray(data) ? data : ((data?.workflows as Json[] | undefined) ?? []))[0];
      if (first && (typeof first.id === 'number' || typeof first.id === 'string')) ctx.workflowId = first.id as number | string;
      return ok('list_workflows answered');
    },
  },
  { actionId: 'get_workflow', prompt: 'Show the details of automation workflow #{workflowId}.', needs: ['workflowId'] },
  { actionId: 'get_workflow_metrics', prompt: 'Show the metrics of automation workflow #{workflowId}.', needs: ['workflowId'] },
];
