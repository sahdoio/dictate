import { describe, expect, it } from 'vitest';
import { classifyEffect } from './run-discovery.use-case.js';

const op = (method: string, operationId: string) => ({ method, operationId }) as Parameters<typeof classifyEffect>[0];

describe('classifyEffect', () => {
  it('keeps reads whose name only contains "send" enabled', () => {
    expect(classifyEffect(op('GET', 'senders_getSenders'), undefined)).toEqual({ destructive: false, outbound: false });
    // Even if the LLM calls it outbound, a GET reads and sends nothing.
    expect(classifyEffect(op('GET', 'senders_getSenders'), 'outbound').outbound).toBe(false);
  });

  it('blocks operations that send or export', () => {
    expect(classifyEffect(op('POST', 'emailCampaigns_sendTestEmail'), 'write').outbound).toBe(true);
    expect(classifyEffect(op('POST', 'emailCampaigns_sendReport'), undefined).outbound).toBe(true);
    expect(classifyEffect(op('POST', 'contacts_requestContactExport'), undefined).outbound).toBe(true);
    expect(classifyEffect(op('POST', 'emailCampaigns_emailExportRecipients'), undefined).outbound).toBe(true);
  });

  it('blocks deletes and removals', () => {
    expect(classifyEffect(op('DELETE', 'contacts_deleteList'), undefined).destructive).toBe(true);
    expect(classifyEffect(op('POST', 'contacts_removeContactFromList'), 'write').destructive).toBe(true);
  });
});
