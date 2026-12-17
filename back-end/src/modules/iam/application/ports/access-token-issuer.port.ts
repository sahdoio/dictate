import type { AuthUser } from '../dto/auth-user.dto.js';

export abstract class AccessTokenIssuer {
  abstract issue(user: AuthUser): Promise<string>;
}
