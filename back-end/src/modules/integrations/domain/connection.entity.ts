import type { AccountInfo } from './account-info.js';

export type Connection = {
  userId: string;
  integrationId: string;
  account: AccountInfo;
  connectedAt: string;
  hasPrivateCredential: boolean;
  /** When the private credential was last saved. */
  privateCredentialSetAt?: string;
};

export type ConnectionCredentials = { apiKey: string; privateCredential?: string };
