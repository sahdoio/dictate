import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuditTrail } from '#modules/audit/application/audit-trail.js';
import type { Connection } from '#modules/integrations/domain/connection.entity.js';
import type { ConnectionRepository } from '#modules/integrations/domain/connection.repository.js';
import type { IntegrationDefinition } from '#modules/integrations/domain/integration-definition.js';
import type { IntegrationRegistry } from '#modules/integrations/domain/integration-registry.js';
import { ConnectionUseCases, normalizePrivateCredential } from './connection.use-cases.js';

describe('normalizePrivateCredential', () => {
  it('accepts the bare value, the whole header line and wrapped lines', () => {
    expect(normalizePrivateCredential('  a=1; b=2  ', 'Cookie')).toBe('a=1; b=2');
    expect(normalizePrivateCredential('cookie: a=1; b=2', 'Cookie')).toBe('a=1; b=2');
    expect(normalizePrivateCredential('Cookie:a=1;\nb=2', 'Cookie')).toBe('a=1; b=2');
    expect(normalizePrivateCredential('"a=1; b=2"', 'Cookie')).toBe('a=1; b=2');
  });
});

function setup() {
  let stored: { value?: string; at?: string } = {};
  const connection = (): Connection => ({
    userId: 'u1',
    integrationId: 'brevo',
    account: {},
    connectedAt: '2026-12-17T00:00:00.000Z',
    hasPrivateCredential: Boolean(stored.value),
    privateCredentialSetAt: stored.at,
  });
  const setPrivateCredential = vi.fn((_u: string, value: string) => (stored = { value, at: '2026-12-17T10:00:00.000Z' }));
  const connections = {
    find: () => connection(),
    setPrivateCredential,
    clearPrivateCredential: vi.fn(() => (stored = {})),
  } as unknown as ConnectionRepository;
  const integration = {
    id: 'brevo',
    suggestions: [],
    privateActions: [{ action: { id: 'create_welcome_workflow', name: 'Create welcome workflow' } }],
    privateAccess: { credentialName: 'Cookie', openUrl: 'https://app.example.com', requestHost: 'api.example.com', requestFilter: 'items', why: 'w', revoke: 'r', expiry: 'e' },
  } as unknown as IntegrationDefinition;
  const registry = { get: () => integration } as unknown as IntegrationRegistry;
  const audit = { record: vi.fn() } as unknown as AuditTrail;
  return { useCases: new ConnectionUseCases(registry, connections, audit), setPrivateCredential, stored: () => stored };
}

describe('ConnectionUseCases private access', () => {
  it('stores the normalized cookie and exposes only its status, date and guide', async () => {
    const { useCases, stored } = setup();
    const view = await useCases.setPrivateAccess('u1', 'Cookie: sid=abc; lang=en');

    expect(stored().value).toBe('sid=abc; lang=en');
    expect(view.privateAccess).toBe('configured');
    expect(view.privateAccessUpdatedAt).toBe('2026-12-17T10:00:00.000Z');
    expect(view.privateAccessGuide?.actions).toEqual([{ id: 'create_welcome_workflow', name: 'Create welcome workflow' }]);
    expect(JSON.stringify(view)).not.toContain('sid=abc');
  });

  it('rejects an API key and values that are not cookies', async () => {
    const { useCases, setPrivateCredential } = setup();
    await expect(useCases.setPrivateAccess('u1', 'xkeysib-123')).rejects.toBeInstanceOf(BadRequestException);
    await expect(useCases.setPrivateAccess('u1', 'just-a-token')).rejects.toBeInstanceOf(BadRequestException);
    await expect(useCases.setPrivateAccess('u1', '  ')).rejects.toBeInstanceOf(BadRequestException);
    expect(setPrivateCredential).not.toHaveBeenCalled();
  });

  it('removes the stored credential', async () => {
    const { useCases } = setup();
    await useCases.setPrivateAccess('u1', 'sid=abc');
    const view = await useCases.clearPrivateAccess('u1');
    expect(view.privateAccess).toBe('missing');
    expect(view.privateAccessUpdatedAt).toBeUndefined();
  });
});
