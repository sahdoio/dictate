import { Injectable } from '@nestjs/common';
import { SecretBox } from '#shared/infra/crypto.js';
import { JsonStore } from '#shared/infra/persistence/json-store.js';
import { env } from '#config/env.js';
import { ConnectionRepository } from '#modules/integrations/domain/connection.repository.js';
import { type Connection } from '#modules/integrations/domain/connection.entity.js';
import type { AccountInfo } from '#modules/integrations/domain/account-info.js';

type StoredConnection = {
  userId: string;
  integrationId: string;
  account: AccountInfo;
  apiKeyEnc: string;
  privateCredentialEnc?: string;
  privateCredentialSetAt?: string;
  connectedAt: string;
};

/** Stores one connection per user. Credentials are encrypted at rest and only decrypted by the executor. */
@Injectable()
export class JsonConnectionRepository extends ConnectionRepository {
  private readonly store = new JsonStore<Record<string, StoredConnection>>('connections.json');
  private readonly box = new SecretBox(env().CREDENTIALS_SECRET);

  find(userId: string): Connection | undefined {
    const c = this.store.read()?.[userId];
    if (!c) return undefined;
    const { apiKeyEnc: _a, privateCredentialEnc, ...rest } = c;
    return { ...rest, hasPrivateCredential: Boolean(privateCredentialEnc) };
  }

  save(userId: string, integrationId: string, account: AccountInfo, apiKey: string): void {
    const all = this.store.read() ?? {};
    all[userId] = { userId, integrationId, account, apiKeyEnc: this.box.encrypt(apiKey), connectedAt: new Date().toISOString() };
    this.store.write(all);
  }

  setPrivateCredential(userId: string, credential: string): void {
    const all = this.store.read() ?? {};
    if (!all[userId]) return;
    all[userId].privateCredentialEnc = this.box.encrypt(credential);
    all[userId].privateCredentialSetAt = new Date().toISOString();
    this.store.write(all);
  }

  clearPrivateCredential(userId: string): void {
    const all = this.store.read() ?? {};
    if (!all[userId]) return;
    delete all[userId].privateCredentialEnc;
    delete all[userId].privateCredentialSetAt;
    this.store.write(all);
  }

  delete(userId: string): void {
    const all = this.store.read() ?? {};
    delete all[userId];
    this.store.write(all);
  }

  /** Only for the executor. Never return these values to a controller or the model. */
  credentials(userId: string): { apiKey: string; privateCredential?: string } | undefined {
    const c = this.store.read()?.[userId];
    if (!c) return undefined;
    return {
      apiKey: this.box.decrypt(c.apiKeyEnc),
      privateCredential: c.privateCredentialEnc ? this.box.decrypt(c.privateCredentialEnc) : undefined,
    };
  }
}
