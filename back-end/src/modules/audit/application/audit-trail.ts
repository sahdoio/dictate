import { Injectable } from '@nestjs/common';
import { log } from '#shared/infra/logging/logger.js';
import type { AuditEvent, NewAuditEvent } from '#modules/audit/domain/audit-event.entity.js';
import { AuditLogRepository } from '#modules/audit/domain/audit-log.repository.js';
import { redact, redactString } from './redact.js';

const MAX_LIST = 200;

/**
 * Records audit events for the other modules. Payloads and errors are redacted here, before they
 * reach storage. Recording never breaks the operation being audited: a failed write is logged.
 */
@Injectable()
export class AuditTrail {
  constructor(private readonly events: AuditLogRepository) {}

  async record(event: NewAuditEvent): Promise<void> {
    try {
      await this.events.append({
        ...event,
        payload: redact(event.payload ?? {}),
        error: event.error ? redactString(event.error) : null,
      });
    } catch (err) {
      log('error', 'audit.write_failed', { type: event.type, error: (err as Error).message });
    }
  }

  list(userId: string, conversationId: string | undefined, limit: number): Promise<AuditEvent[]> {
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), MAX_LIST) : 50;
    return this.events.list({ userId, conversationId, limit: safeLimit });
  }
}
