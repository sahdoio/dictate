import { DataSource, type DataSourceOptions } from 'typeorm';
import { env } from '../../../config/env.js';
import { UserOrmEntity } from '../../../modules/iam/infra/persistence/user.orm-entity.js';
import { CreateUsers1797523200000 } from './migrations/1797523200000-CreateUsers.js';

/**
 * Single source of truth for the database config, shared by the Nest app and the db:* scripts.
 * New migrations must be added to the `migrations` array (explicit list: works the same from
 * TypeScript sources and from the compiled build).
 */
export function dataSourceOptions(): DataSourceOptions {
  return {
    type: 'postgres',
    url: env().DATABASE_URL,
    entities: [UserOrmEntity],
    migrations: [CreateUsers1797523200000],
    migrationsTableName: 'migrations',
    synchronize: false,
    logging: ['error'],
  };
}

export const createDataSource = () => new DataSource(dataSourceOptions());
