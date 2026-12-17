import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { log } from '#shared/infra/logging/logger.js';
import { UserRepository } from '#modules/iam/domain/user.repository.js';
import { type AuthUser } from './dto/auth-user.dto.js';
import { type User } from '#modules/iam/domain/user.entity.js';
import { AccessTokenIssuer } from './ports/access-token-issuer.port.js';
import { PasswordHasher } from './ports/password-hasher.port.js';

const toView = (user: User): AuthUser => ({ id: user.id, email: user.email, name: user.name });

@Injectable()
export class LoginUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: AccessTokenIssuer,
  ) {}

  async login(email: string, password: string): Promise<{ accessToken: string; user: AuthUser }> {
    if (!email?.trim() || !password) throw new BadRequestException('Email and password are required.');
    const user = await this.users.findByEmail(email.trim().toLowerCase());
    // Same message for unknown email and wrong password, so accounts cannot be enumerated.
    if (!user || !(await this.passwords.verify(password, user.passwordHash))) {
      log('warn', 'auth.login_failed');
      throw new UnauthorizedException('Invalid email or password.');
    }
    const view = toView(user);
    const accessToken = await this.tokens.issue(view);
    log('info', 'auth.login_succeeded', { userId: user.id });
    return { accessToken, user: view };
  }

  async me(userId: string): Promise<{ user: AuthUser }> {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundException('User not found.');
    return { user: toView(user) };
  }
}
