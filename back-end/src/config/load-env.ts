import { config } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// One .env at the repository root serves the API, the db:* scripts, the tests and docker compose.
// Scripts run with back-end/ as the working directory; variables already set (e.g. by make) win.
for (const candidate of ['../.env', '.env']) {
  const path = resolve(process.cwd(), candidate);
  if (existsSync(path)) {
    config({ path, quiet: true });
    break;
  }
}
