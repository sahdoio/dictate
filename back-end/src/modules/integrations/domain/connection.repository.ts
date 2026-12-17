import type { AccountInfo } from './account-info.js';
import type { Connection, ConnectionCredentials } from './connection.entity.js';

/** One product connection per user. Implementations must store credentials encrypted. */
export abstract class ConnectionRepository {
  abstract find(userId: string): Connection | undefined;
  abstract save(userId: string, integrationId: string, account: AccountInfo, apiKey: string): void;
  abstract setPrivateCredential(userId: string, credential: string): void;
  abstract clearPrivateCredential(userId: string): void;
  abstract delete(userId: string): void;
  /** Decrypted credentials. Only the action executor may call this. */
  abstract credentials(userId: string): ConnectionCredentials | undefined;
}
