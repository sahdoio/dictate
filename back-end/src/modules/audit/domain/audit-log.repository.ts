import type { AuditEvent, NewAuditEvent } from './audit-event.entity.js';

export type AuditQuery = { userId: string; conversationId?: string; limit: number };

/** Append-only: there is no update or delete. */
export abstract class AuditLogRepository {
  abstract append(event: NewAuditEvent): Promise<void>;
  /** Newest first. */
  abstract list(query: AuditQuery): Promise<AuditEvent[]>;
}
