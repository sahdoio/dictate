import 'reflect-metadata';
import '#config/load-env';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDataSource } from './data-source';
import { seedDefaultUser } from './seeds/default-user.seed';

/**
 * Database commands (also exposed as make targets):
 *   db:migrate            run pending migrations
 *   db:revert             revert the last migration
 *   db:status             list migrations and whether they ran
 *   db:seed               create the default user (idempotent)
 *   db:reset              drop every table, migrate and seed again
 *   db:setup              migrate + seed
 *   db:migration <name>   create an empty migration file
 */
const [command, arg] = process.argv.slice(2);

if (command === 'migration') {
  if (!arg) throw new Error('Usage: db:migration <name>, e.g. db:migration create_campaigns');
  const ts = Date.now();
  const className = arg.replace(/(^|[_-])(\w)/g, (_, __, c: string) => c.toUpperCase()) + ts;
  const file = join(__dirname, 'migrations', `${ts}-${arg}.ts`);
  writeFileSync(
    file,
    `import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ${className} implements MigrationInterface {
  name = '${className}';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(\`\`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(\`\`);
  }
}
`,
  );
  console.log(`Created ${file}\nRegister ${className} in src/shared/infra/database/data-source.ts (migrations array).`);
  process.exit(0);
}

async function main() {
  const ds = createDataSource();
  await ds.initialize();
  try {
    switch (command) {
      case 'reset':
        await ds.dropDatabase();
        console.log('Dropped every table.');
      // falls through
      case 'setup':
      case 'migrate': {
        const ran = await ds.runMigrations();
        console.log(ran.length ? `Ran ${ran.length} migration(s): ${ran.map((m) => m.name).join(', ')}` : 'No pending migrations.');
        if (command === 'migrate') break;
      }
      // falls through
      case 'seed': {
        const { created, email } = await seedDefaultUser(ds);
        console.log(created ? `Created default user ${email}.` : `Default user ${email} already exists.`);
        break;
      }
      case 'revert':
        await ds.undoLastMigration();
        console.log('Reverted the last migration.');
        break;
      case 'status': {
        const executed = new Set((await ds.query(`SELECT name FROM "migrations"`).catch(() => [])).map((r: { name: string }) => r.name));
        for (const m of ds.migrations) console.log(`${executed.has(m.name!) ? '[x]' : '[ ]'} ${m.name}`);
        break;
      }
      default:
        console.error('Usage: db:migrate | db:revert | db:status | db:seed | db:reset | db:setup | db:migration <name>');
        process.exitCode = 1;
    }
  } finally {
    await ds.destroy();
  }
}

void main();
