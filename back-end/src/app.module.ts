import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dataSourceOptions } from './shared/infra/database/data-source';
import { LoggingModule } from './shared/infra/logging/logging.module';
import { AuditModule } from './modules/audit/audit.module';
import { AiPlatformModule } from './modules/ai-platform/ai-platform.module';
import { Public } from './modules/iam/infra/http/auth.decorators';
import { IamModule } from './modules/iam/iam.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';

@Controller('health')
class HealthController {
  @Public()
  @Get()
  health() {
    return { status: 'ok' };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    LoggingModule,
    // Pending migrations run on startup so a fresh clone works; `make db-seed` creates the default user.
    TypeOrmModule.forRootAsync({ useFactory: () => ({ ...dataSourceOptions(), migrationsRun: true }) }),
    IamModule,
    AuditModule,
    IntegrationsModule,
    AiPlatformModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
