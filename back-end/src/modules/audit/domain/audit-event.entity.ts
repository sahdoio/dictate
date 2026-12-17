export type AuditEventType =
  | 'chat.message'
  | 'chat.turn'
  | 'action.executed'
  | 'action.verified'
  | 'connection.connected'
  | 'connection.failed'
  | 'connection.private_access_configured'
  | 'connection.private_access_removed'
  | 'connection.disconnected'
  | 'discovery.finished';

export type AuditStatus = 'success' | 'error' | 'blocked';

/** One immutable fact in the audit trail: who did what, when, and with which outcome. */
export type AuditEvent = {
  id: string;
  occurredAt: string;
  userId: string | null;
  type: AuditEventType;
  status: AuditStatus;
  conversationId: string | null;
  runId: string | null;
  actionId: string | null;
  durationMs: number | null;
  requestId: string | null;
  traceId: string | null;
  /** Already redacted: never credentials, contact data masked. */
  payload: Record<string, unknown>;
  error: string | null;
};

/** What callers provide; the id, time and correlation ids are filled when the event is stored. */
export type NewAuditEvent = Pick<AuditEvent, 'userId' | 'type' | 'status'> &
  Partial<Pick<AuditEvent, 'conversationId' | 'runId' | 'actionId' | 'durationMs' | 'payload' | 'error'>>;
