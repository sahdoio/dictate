import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { AuditEventType, AuditStatus } from '#modules/audit/domain/audit-event.entity.js';

@Entity('audit_events')
export class AuditEventOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn({ name: 'occurred_at', type: 'timestamptz' })
  occurredAt: Date;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ type: 'varchar', length: 64 })
  type: AuditEventType;

  @Column({ type: 'varchar', length: 16 })
  status: AuditStatus;

  @Column({ name: 'conversation_id', type: 'varchar', length: 40, nullable: true })
  conversationId: string | null;

  @Column({ name: 'run_id', type: 'varchar', length: 40, nullable: true })
  runId: string | null;

  @Column({ name: 'action_id', type: 'varchar', length: 128, nullable: true })
  actionId: string | null;

  @Column({ name: 'duration_ms', type: 'integer', nullable: true })
  durationMs: number | null;

  @Column({ name: 'request_id', type: 'varchar', length: 64, nullable: true })
  requestId: string | null;

  @Column({ name: 'trace_id', type: 'varchar', length: 32, nullable: true })
  traceId: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  payload: Record<string, unknown>;

  @Column({ type: 'text', nullable: true })
  error: string | null;
}
