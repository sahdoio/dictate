import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { log } from '../../common/logger.js';
import type { AuthUser } from './auth.decorators.js';
import { verifyPassword } from './password.js';
import { User } from './user.entity.js';

@Injectable()
export class LoginUseCase {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, password: string): Promise<{ accessToken: string; user: AuthUser }> {
    if (!email?.trim() || !password) throw new BadRequestException('Email and password are required.');
    const user = await this.users.findOneBy({ email: email.trim().toLowerCase() });
    // Same message for unknown email and wrong password, so accounts cannot be enumerated.
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      log('warn', 'auth.login_failed');
      throw new UnauthorizedException('Invalid email or password.');
    }
    const view = { id: user.id, email: user.email, name: user.name };
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, name: user.name });
    log('info', 'auth.login_succeeded', { userId: user.id });
    return { accessToken, user: view };
  }

  async me(userId: string): Promise<{ user: AuthUser }> {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found.');
    return { user: { id: user.id, email: user.email, name: user.name } };
  }
}
