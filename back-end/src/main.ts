import './config/load-env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';

async function bootstrap() {
  const config = env(); // fail fast on invalid configuration
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: config.FRONTEND_ORIGIN });
  app.setGlobalPrefix('api');
  await app.listen(config.PORT);
  console.log(`Dictate API listening on http://localhost:${config.PORT}/api`);
}
await bootstrap();
