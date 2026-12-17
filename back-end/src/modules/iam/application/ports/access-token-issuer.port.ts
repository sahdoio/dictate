import type { AuthUser } from '#modules/iam/application/dto/auth-user.dto.js';

export abstract class AccessTokenIssuer {
  abstract issue(user: AuthUser): Promise<string>;
}
