import type { PrivateActionDefinition } from '#modules/integrations/domain/private-action-definition.js';

/**
 * Private actions: operations available to an authenticated Brevo user in the dashboard
 * that are not part of the public API reference. Each one carries its evidence.
 *
 * The transport below is filled in from the sanitized capture in
 * evidence/create_welcome_workflow/capture.md. Until that capture exists the action
 * stays disabled and its verification status stays "documented".
 */
export const brevoPrivateActions: PrivateActionDefinition[] = [
  {
    credentialHeader: 'Cookie',
    action: {
      id: 'create_welcome_workflow',
      product: 'brevo',
      name: 'Create welcome workflow from template',
      description:
        'Creates a new automation workflow from Brevo\'s "Welcome message" template and leaves it inactive (not running). Use when the user asks for a welcome / onboarding automation. Returns the new workflow ID.',
      category: 'Automation',
      classification: 'private',
      auth: { type: 'session' },
      input: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Workflow name shown in Brevo. Defaults to "Welcome message".' },
        },
        additionalProperties: false,
      },
      output: { type: 'object', properties: { id: { type: 'integer' } } },
      transport: {
        method: 'POST',
        baseUrl: 'https://app.brevo.com',
        path: '/__pending_capture__',
        params: [{ name: 'name', in: 'body' }],
      },
      sources: [
        { kind: 'docs', ref: 'https://help.brevo.com/hc/en-us/articles/15476926804370' },
        { kind: 'openapi', ref: 'Public API documents only automation_listWorkflows / automation_getWorkflow (read).' },
      ],
      verification: {
        status: 'documented',
        note: 'Available in the dashboard (template gallery). Internal endpoint capture pending.',
      },
      enabled: false,
      disabledReason: 'Waiting for the sanitized capture of the dashboard endpoint.',
    },
    check: {
      readActionId: 'get_workflow',
      buildReadArgs: (response) => {
        const id = (response as { id?: number | string } | null)?.id;
        return id === undefined ? null : { workflowId: Number(id) };
      },
      assert: (read) => {
        const wf = read as { id?: number; status?: string } | null;
        if (!wf?.id) return { ok: false, detail: 'Workflow not found through the public API.' };
        return wf.status === 'inactive'
          ? { ok: true, detail: `Workflow #${wf.id} exists and is inactive.` }
          : { ok: false, detail: `Workflow #${wf.id} exists but its status is "${wf.status}".` };
      },
    },
  },
];
