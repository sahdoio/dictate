import './config/load-env.js';
// Must run before Nest and its dependencies are loaded, so they get instrumented.
import './shared/infra/telemetry/tracing.js';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';
import { requestIdMiddleware } from './shared/infra/logging/request-context.js';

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
await bootstrap();
