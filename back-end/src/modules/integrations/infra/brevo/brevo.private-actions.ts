import type { PrivateActionDefinition } from '#modules/integrations/domain/private-action-definition.js';

/**
 * Private actions: operations available to an authenticated Brevo user in the dashboard
 * that are not part of the public API reference. Each one carries its evidence.
 *
 * The transport below comes from the sanitized capture in
 * evidence/create_welcome_workflow/capture.md.
 */
export const brevoPrivateActions: PrivateActionDefinition[] = [
  {
    credentialHeader: 'Cookie',
    action: {
      id: 'create_welcome_workflow',
      product: 'brevo',
      name: 'Create welcome workflow from template',
      description:
        'Creates a new automation workflow from Brevo\'s "Welcome message" template (contact added to list → wait 2 days → send an email). The workflow is created inactive: it sends nothing until someone completes and activates it in Brevo. Use when the user asks for a welcome / onboarding automation. Returns the new workflow ID as scenario_id.',
      category: 'Automation',
      classification: 'private',
      auth: { type: 'session' },
      input: {
        type: 'object',
        properties: {
          workflow_name: { type: 'string', minLength: 1, maxLength: 200, description: 'Workflow name shown in Brevo. Defaults to "Welcome message".' },
        },
        additionalProperties: false,
      },
      output: { type: 'object', properties: { scenario_id: { type: 'integer', description: 'ID of the new workflow (same ID as get_workflow).' } } },
      transport: {
        method: 'POST',
        baseUrl: 'https://workflow-apis.brevo.com',
        path: '/v1/workflow/create',
        params: [{ name: 'workflow_name', in: 'body' }],
        bodyDefaults: {
          workflow_name: 'Welcome message',
          workflow_desc: 'Send a welcome message after a subscriber joins your list.',
          multiple_trigger: false,
          premade_id: 1,
          is_new_editor: true,
          premade_lang: 'en',
        },
      },
      sources: [
        { kind: 'ui_capture', ref: 'evidence/create_welcome_workflow/capture.md' },
        { kind: 'docs', ref: 'https://help.brevo.com/hc/en-us/articles/15476926804370' },
        { kind: 'openapi', ref: 'Public API documents only automation_listWorkflows / automation_getWorkflow (read).' },
      ],
      verification: {
        status: 'observed',
        evidence: 'evidence/create_welcome_workflow/capture.md',
        note: 'Captured from the dashboard template gallery (Automations → Create an automation → Welcome message). Not reproduced from Dictate: Brevo refused a freshly copied dashboard login outside its browser (HTTP 403) and signed that browser out.',
      },
      enabled: true,
    },
    check: {
      readActionId: 'get_workflow',
      buildReadArgs: (response) => {
        const id = (response as { scenario_id?: number | string } | null)?.scenario_id;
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
