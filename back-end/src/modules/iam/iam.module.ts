import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { env } from '../../config/env.js';
import { LoginUseCase } from './application/login.use-case.js';
import { AccessTokenIssuer } from './application/ports/access-token-issuer.port.js';
import { PasswordHasher } from './application/ports/password-hasher.port.js';
import { UserRepository } from './domain/user.repository.js';
import { AuthController } from './infra/http/auth.controller.js';
import { AuthGuard } from './infra/http/auth.guard.js';
import { TypeOrmUserRepository } from './infra/persistence/typeorm-user.repository.js';
import { UserOrmEntity } from './infra/persistence/user.orm-entity.js';
import { JwtAccessTokenIssuer } from './infra/security/jwt-access-token-issuer.js';
import { ScryptPasswordHasher } from './infra/security/scrypt-password-hasher.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserOrmEntity]),
    JwtModule.registerAsync({
      useFactory: () => ({ secret: env().JWT_SECRET, signOptions: { expiresIn: env().JWT_EXPIRES_IN_SECONDS } }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    LoginUseCase,
    { provide: UserRepository, useClass: TypeOrmUserRepository },
    { provide: PasswordHasher, useClass: ScryptPasswordHasher },
    { provide: AccessTokenIssuer, useClass: JwtAccessTokenIssuer },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class IamModule {}
