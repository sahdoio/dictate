import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js';
import { requestContext } from '../../../../shared/infra/logging/request-context.js';
import { activeTraceIds } from '../../../../shared/infra/telemetry/spans.js';
import type { AuditEvent, NewAuditEvent } from '../../domain/audit-event.entity.js';
import { AuditLogRepository, type AuditQuery } from '../../domain/audit-log.repository.js';
import { AuditEventOrmEntity } from './audit-event.orm-entity.js';

const toEvent = (row: AuditEventOrmEntity): AuditEvent => ({
  id: row.id,
  occurredAt: row.occurredAt.toISOString(),
  userId: row.userId,
  type: row.type,
  status: row.status,
  conversationId: row.conversationId,
  runId: row.runId,
  actionId: row.actionId,
  durationMs: row.durationMs,
  requestId: row.requestId,
  traceId: row.traceId,
  payload: row.payload,
  error: row.error,
});

/** Inserts only. The request id and the trace id come from the current request and span. */
@Injectable()
export class TypeOrmAuditLogRepository extends AuditLogRepository {
  constructor(@InjectRepository(AuditEventOrmEntity) private readonly repo: Repository<AuditEventOrmEntity>) {
    super();
  }

  async append(event: NewAuditEvent): Promise<void> {
    const row: QueryDeepPartialEntity<AuditEventOrmEntity> = {
      userId: event.userId,
      type: event.type,
      status: event.status,
      conversationId: event.conversationId ?? null,
      runId: event.runId ?? null,
      actionId: event.actionId ?? null,
      durationMs: event.durationMs ?? null,
      requestId: requestContext.getStore()?.requestId ?? null,
      traceId: activeTraceIds()?.traceId ?? null,
      error: event.error ?? null,
    };
    // jsonb column: TypeORM's deep-partial type does not fit an arbitrary object, the value is valid.
    row.payload = (event.payload ?? {}) as QueryDeepPartialEntity<Record<string, unknown>>;
    await this.repo.insert(row);
  }

  async list({ userId, conversationId, limit }: AuditQuery): Promise<AuditEvent[]> {
    const rows = await this.repo.find({
      where: { userId, ...(conversationId ? { conversationId } : {}) },
      order: { occurredAt: 'DESC' },
      take: limit,
    });
    return rows.map(toEvent);
  }
}
