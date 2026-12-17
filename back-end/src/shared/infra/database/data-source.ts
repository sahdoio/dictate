import { DataSource, type DataSourceOptions } from 'typeorm';
import { env } from '../../../config/env.js';
import { ConversationOrmEntity } from '../../../modules/ai-platform/infra/persistence/conversation.orm-entity.js';
import { MessageOrmEntity } from '../../../modules/ai-platform/infra/persistence/message.orm-entity.js';
import { AuditEventOrmEntity } from '../../../modules/audit/infra/persistence/audit-event.orm-entity.js';
import { UserOrmEntity } from '../../../modules/iam/infra/persistence/user.orm-entity.js';
import { CreateUsers1797523200000 } from './migrations/1797523200000-CreateUsers.js';
import { CreateConversations1797609600000 } from './migrations/1797609600000-CreateConversations.js';
import { CreateAuditEvents1797609600001 } from './migrations/1797609600001-CreateAuditEvents.js';

/**
 * Single source of truth for the database config, shared by the Nest app and the db:* scripts.
 * New migrations must be added to the `migrations` array (explicit list: works the same from
 * TypeScript sources and from the compiled build).
 */
export function dataSourceOptions(): DataSourceOptions {
  return {
    type: 'postgres',
    url: env().DATABASE_URL,
    entities: [UserOrmEntity, ConversationOrmEntity, MessageOrmEntity, AuditEventOrmEntity],
    migrations: [CreateUsers1797523200000, CreateConversations1797609600000, CreateAuditEvents1797609600001],
    migrationsTableName: 'migrations',
    synchronize: false,
    logging: ['error'],
  };
}

export const createDataSource = () => new DataSource(dataSourceOptions());
