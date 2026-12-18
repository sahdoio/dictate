import './config/load-env.js';
// LangSmith is for the evals only: the API's traces go to Jaeger, and a LANGSMITH_* key in .env
// must never turn on uploads from the running app.
process.env.LANGSMITH_TRACING = 'false';
process.env.LANGCHAIN_TRACING_V2 = 'false';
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
