import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUserId } from '#modules/iam/infra/http/auth.decorators.js';
import { AuditTrail } from '#modules/audit/application/audit-trail.js';

/** Read-only view of the signed-in user's own audit trail. */
@Controller('audit/events')
export class AuditController {
  constructor(private readonly audit: AuditTrail) {}

  @Get()
  async list(@CurrentUserId() userId: string, @Query('conversationId') conversationId?: string, @Query('limit') limit?: string) {
    return { events: await this.audit.list(userId, conversationId || undefined, Number(limit ?? 50)) };
  }
}
