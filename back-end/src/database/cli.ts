import 'reflect-metadata';
import 'dotenv/config';
import { createDataSource } from './data-source.js';
import { seedDefaultUser } from './seeds/default-user.seed.js';

/**
 * Database commands:
 *   pnpm db:migrate   run pending migrations
 *   pnpm db:revert    revert the last migration
 *   pnpm db:seed      create the default user
 *   pnpm db:setup     migrate + seed
 */
const command = process.argv[2];
const ds = createDataSource();
await ds.initialize();

try {
  if (command === 'migrate' || command === 'setup') {
    const ran = await ds.runMigrations();
    console.log(ran.length ? `Ran ${ran.length} migration(s): ${ran.map((m) => m.name).join(', ')}` : 'No pending migrations.');
  }
  if (command === 'revert') {
    await ds.undoLastMigration();
    console.log('Reverted the last migration.');
  }
  if (command === 'seed' || command === 'setup') {
    const { created, email } = await seedDefaultUser(ds);
    console.log(created ? `Created default user ${email}.` : `Default user ${email} already exists.`);
  }
  if (!['migrate', 'revert', 'seed', 'setup'].includes(command ?? '')) {
    console.error('Usage: db:migrate | db:revert | db:seed | db:setup');
    process.exitCode = 1;
  }
} finally {
  await ds.destroy();
}
