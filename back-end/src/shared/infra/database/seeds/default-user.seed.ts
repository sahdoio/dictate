import type { DataSource } from 'typeorm';
import { env } from '../../../../config/env.js';
import { hashPassword } from '../../../../modules/iam/infra/security/scrypt-password-hasher.js';
import { UserOrmEntity } from '../../../../modules/iam/infra/persistence/user.orm-entity.js';

/** Creates the default local user. Idempotent: running it twice keeps one user. */
export async function seedDefaultUser(ds: DataSource): Promise<{ created: boolean; email: string }> {
  const { SEED_USER_EMAIL, SEED_USER_PASSWORD, SEED_USER_NAME } = env();
  const repo = ds.getRepository(UserOrmEntity);
  const email = SEED_USER_EMAIL.toLowerCase();
  if (await repo.findOneBy({ email })) return { created: false, email };
  await repo.save(repo.create({ email, name: SEED_USER_NAME, passwordHash: await hashPassword(SEED_USER_PASSWORD) }));
  return { created: true, email };
}
