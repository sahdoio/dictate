import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';

export const IS_PUBLIC = 'iam:isPublic';

/** Marks a route as reachable without a token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

import type { AuthUser } from '#modules/iam/application/dto/auth-user.dto.js';
export type { AuthUser };

/** Injects the authenticated user's id (set by AuthGuard). */
export const CurrentUserId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
  return req.user!.id;
});
