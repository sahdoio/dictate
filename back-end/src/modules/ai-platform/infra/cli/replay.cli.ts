import 'reflect-metadata';
import '#config/load-env.js';
import { NestFactory } from '@nestjs/core';
import { env } from '#config/env.js';
import { ReplayCatalogUseCase } from '#modules/ai-platform/application/replay-catalog.use-case.js';
import { UserRepository } from '#modules/iam/domain/user.repository.js';
import { AppModule } from '#src/app.module.js';

/**
 * Replays the catalog with a fresh agent per action (`make replay`).
 *   pnpm replay                                  every replay case, as the default user
 *   pnpm replay --only get_lists,create_list     some actions only
 *   pnpm replay --email you@company.com          as another user of the app
 * The user must have a product connected and a discovered catalog; the LLM key must be set.
 * It runs from the compiled build (dist/), like the API: Nest's dependency injection needs the
 * decorator metadata that tsc emits and tsx does not. `make go` keeps dist/ up to date.
 */
const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
try {
  const email = option('email') ?? env().SEED_USER_EMAIL;
  const user = await app.get(UserRepository, { strict: false }).findByEmail(email);
  if (!user) throw new Error(`No user ${email}. Run make db-seed or pass --email.`);

  const only = option('only')?.split(',').map((s) => s.trim()).filter(Boolean);
  console.log(`Replaying the catalog with a fresh agent per action, as ${email}…`);
  const { report, path } = await app.get(ReplayCatalogUseCase).run(user.id, { only, model: env().LLM_MODEL });

  for (const r of report.results) console.log(`${r.outcome.padEnd(10)} ${r.actionId.padEnd(32)} ${r.detail}`);
  const t = report.totals;
  console.log(`\n${t.reproduced} reproduced · ${t.failed} failed · ${t.skipped} skipped (${t.cases} cases)\nEvidence: ${path}`);
} finally {
  await app.close();
}
