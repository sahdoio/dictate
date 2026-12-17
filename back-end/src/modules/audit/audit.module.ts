import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditTrail } from './application/audit-trail';
import { AuditLogRepository } from './domain/audit-log.repository';
import { AuditController } from './infra/http/audit.controller';
import { AuditEventOrmEntity } from './infra/persistence/audit-event.orm-entity';
import { TypeOrmAuditLogRepository } from './infra/persistence/typeorm-audit-log.repository';

@Module({
  imports: [TypeOrmModule.forFeature([AuditEventOrmEntity])],
  controllers: [AuditController],
  providers: [AuditTrail, { provide: AuditLogRepository, useClass: TypeOrmAuditLogRepository }],
  exports: [AuditTrail],
})
export class AuditModule {}
