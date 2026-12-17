import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiPlatformModule } from './modules/ai-platform/ai-platform.module.js';
import { IntegrationsModule } from './modules/integrations/integrations.module.js';

@Controller('health')
class HealthController {
  @Get()
  health() {
    return { status: 'ok' };
  }
}

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), IntegrationsModule, AiPlatformModule],
  controllers: [HealthController],
})
export class AppModule {}
