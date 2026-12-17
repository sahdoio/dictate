import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditTrail } from './application/audit-trail.js';
import { AuditLogRepository } from './domain/audit-log.repository.js';
import { AuditController } from './infra/http/audit.controller.js';
import { AuditEventOrmEntity } from './infra/persistence/audit-event.orm-entity.js';
import { TypeOrmAuditLogRepository } from './infra/persistence/typeorm-audit-log.repository.js';

@Module({
  imports: [TypeOrmModule.forFeature([AuditEventOrmEntity])],
  controllers: [AuditController],
  providers: [AuditTrail, { provide: AuditLogRepository, useClass: TypeOrmAuditLogRepository }],
  exports: [AuditTrail],
})
export class AuditModule {}
