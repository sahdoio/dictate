import './config/load-env';
// Must run before Nest and its dependencies are loaded, so they get instrumented.
import './shared/infra/telemetry/tracing';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { env } from './config/env';
import { requestIdMiddleware } from './shared/infra/logging/request-context';

async function bootstrap() {
  const config = env(); // fail fast on invalid configuration
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.use(requestIdMiddleware);
  app.enableCors({ origin: config.FRONTEND_ORIGIN, exposedHeaders: ['x-request-id'] });
  app.setGlobalPrefix('api');
  await app.listen(config.PORT);
  app.get(Logger).log(`Dictate API listening on http://localhost:${config.PORT}/api`, 'Bootstrap');
}
void bootstrap();
