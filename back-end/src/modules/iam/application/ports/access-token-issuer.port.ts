import type { AuthUser } from '../../domain/user.js';

export abstract class AccessTokenIssuer {
  abstract issue(user: AuthUser): Promise<string>;
}
