import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { env } from '../config/env.js';
import { User } from '../modules/iam/user.entity.js';
import { CreateUsers1797523200000 } from './migrations/1797523200000-CreateUsers.js';

/** Single source of truth for the database config, shared by the Nest app and the db:* scripts. */
export function dataSourceOptions(): DataSourceOptions {
  const file = env().DATABASE_FILE;
  mkdirSync(dirname(file), { recursive: true });
  return {
    type: 'better-sqlite3',
    database: file,
    entities: [User],
    migrations: [CreateUsers1797523200000],
    synchronize: false,
    logging: ['error'],
  };
}

export const createDataSource = () => new DataSource(dataSourceOptions());
